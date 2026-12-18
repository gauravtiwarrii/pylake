use rand::RngCore;
use reqwest::blocking::{multipart, Client};
use serde_json::{json, Value};
use std::{
    fs::{self, File, OpenOptions},
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::State;

#[derive(Default)]
struct Status { port: Option<u16>, token: String, error: Option<String> }

pub struct Bridge {
    status: Mutex<Status>,
    child: Mutex<Option<Child>>,
    #[cfg(windows)]
    job: Mutex<Option<std::os::windows::io::OwnedHandle>>,
    stopping: AtomicBool,
    log_path: PathBuf,
}

impl Bridge {
    pub fn new(log_path: PathBuf) -> Self {
        Self { status: Mutex::new(Status::default()), child: Mutex::new(None), #[cfg(windows)] job: Mutex::new(None), stopping: AtomicBool::new(false), log_path }
    }

    fn log(&self, line: &str) {
        if let Ok(metadata) = fs::metadata(&self.log_path) {
            if metadata.len() > 2 * 1024 * 1024 {
                let _ = fs::rename(&self.log_path, self.log_path.with_extension("old.log"));
            }
        }
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&self.log_path) {
            let _ = writeln!(file, "{}", line.chars().take(2000).collect::<String>());
        }
    }

    fn endpoint(&self) -> Result<(u16, String), String> {
        let status = self.status.lock().map_err(|_| "Local engine state unavailable")?;
        status.port.map(|port| (port, status.token.clone()))
            .ok_or_else(|| status.error.clone().unwrap_or_else(|| "Local engine is starting".into()))
    }

    fn client(timeout: u64) -> Result<Client, String> {
        Client::builder().timeout(Duration::from_secs(timeout)).build()
            .map_err(|_| "Unable to open local connection".into())
    }

    fn request(&self, method: &str, path: &str, body: Option<Value>) -> Result<Value, String> {
        let (port, token) = self.endpoint()?;
        let client = Self::client(45)?;
        let url = format!("http://127.0.0.1:{port}{path}");
        let request = match method {
            "POST" => client.post(url),
            "PATCH" => client.patch(url),
            _ => client.get(url),
        };
        let request = request.header("X-PyLake-Session", token);
        let request = if let Some(value) = body { request.json(&value) } else { request };
        let response = request.send().map_err(|_| "Local engine is unavailable; it will restart automatically")?;
        let code = response.status();
        let value: Value = response.json().map_err(|_| "Local engine returned invalid data")?;
        if !code.is_success() {
            return Err(value.get("detail").and_then(Value::as_str).unwrap_or("Local operation failed").to_string());
        }
        Ok(value)
    }

    fn import(&self, workspace_id: &str) -> Result<Value, String> {
        let path = rfd::FileDialog::new().add_filter("Data files", &["csv", "parquet"])
            .pick_file().ok_or("File selection cancelled")?;
        let size = fs::metadata(&path).map_err(|_| "Unable to read selected file")?.len();
        if size > 100 * 1024 * 1024 { return Err("File exceeds the 100 MiB import limit".into()); }
        let name = path.file_name().and_then(|name| name.to_str()).ok_or("Invalid filename")?.to_string();
        let file = File::open(path).map_err(|_| "Unable to read selected file")?;
        let form = multipart::Form::new().part("file", multipart::Part::reader_with_length(file, size).file_name(name));
        let (port, token) = self.endpoint()?;
        let response = Self::client(600)?.post(format!("http://127.0.0.1:{port}/workspaces/{workspace_id}/datasets"))
            .header("X-PyLake-Session", token).multipart(form).send()
            .map_err(|_| "Import failed because the local engine is unavailable")?;
        let code = response.status();
        let value: Value = response.json().map_err(|_| "Local engine returned invalid data")?;
        if !code.is_success() {
            return Err(value.get("detail").and_then(Value::as_str).unwrap_or("Import failed").to_string());
        }
        Ok(value)
    }

    fn export(&self, workspace_id: &str, sql: &str, format: &str) -> Result<Value, String> {
        let path = rfd::FileDialog::new()
            .set_file_name(&format!("pylake-results.{format}"))
            .save_file().ok_or("Export cancelled")?;
        let (port, token) = self.endpoint()?;
        let response = Self::client(90)?.post(format!("http://127.0.0.1:{port}/workspaces/{workspace_id}/sql/export"))
            .header("X-PyLake-Session", token)
            .json(&json!({"sql": sql, "format": format})).send()
            .map_err(|_| "Export failed because the local engine is unavailable")?;
        if !response.status().is_success() {
            let detail = response.json::<Value>().ok().and_then(|value| value.get("detail").and_then(Value::as_str).map(str::to_owned));
            return Err(detail.unwrap_or_else(|| "Export failed".into()));
        }
        let bytes = response.bytes().map_err(|_| "Unable to receive export")?;
        fs::write(&path, bytes).map_err(|_| "Unable to save exported file")?;
        Ok(json!({"saved": true}))
    }

    fn kill_child(&self) {
        #[cfg(windows)]
        { self.job.lock().unwrap().take(); }
        if let Ok(mut guard) = self.child.lock() {
            if let Some(mut child) = guard.take() { let _ = child.kill(); let _ = child.wait(); }
        }
    }

    pub fn stop(&self) {
        self.stopping.store(true, Ordering::SeqCst);
        self.kill_child();
    }
}

pub fn supervise(bridge: Arc<Bridge>, binary: PathBuf, data_dir: PathBuf) {
    thread::spawn(move || {
        let mut failures = 0u8;
        while !bridge.stopping.load(Ordering::SeqCst) {
            let mut random = [0u8; 32];
            rand::rng().fill_bytes(&mut random);
            let token: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
            let mut command = Command::new(&binary);
            #[cfg(windows)]
            crate::job::suspend(&mut command);
            let child = command.env("PYLAKE_DESKTOP_SESSION", &token)
                .env("PYLAKE_DESKTOP_DATA_DIR", &data_dir)
                .env("PYLAKE_DESKTOP_PARENT_PID", std::process::id().to_string())
                .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn();
            let mut child = match child {
                Ok(child) => child,
                Err(_) => {
                    bridge.status.lock().unwrap().error = Some("Unable to launch the bundled local engine".into());
                    bridge.log("Sidecar launch failed");
                    break;
                }
            };
            #[cfg(windows)]
            match crate::job::contain_and_resume(&mut child) {
                Ok(job) => { *bridge.job.lock().unwrap() = Some(job); }
                Err(error) => {
                    bridge.log(&format!("Unable to contain sidecar process: {error}"));
                    bridge.status.lock().unwrap().error = Some("Unable to supervise the local engine".into());
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
            }
            let stdout = child.stdout.take().expect("piped stdout");
            let stderr = child.stderr.take().expect("piped stderr");
            let (sender, receiver) = std::sync::mpsc::channel();
            let logger = bridge.clone();
            thread::spawn(move || {
                for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                    if let Some(port) = line.strip_prefix("PYLAKE_READY:").and_then(|value| value.parse::<u16>().ok()) {
                        let _ = sender.send(port);
                    } else { logger.log(&line); }
                }
            });
            let logger = bridge.clone();
            thread::spawn(move || {
                for line in BufReader::new(stderr).lines().map_while(Result::ok) { logger.log(&line); }
            });
            *bridge.child.lock().unwrap() = Some(child);
            let port = receiver.recv_timeout(Duration::from_secs(30)).ok();
            let ready = port.and_then(|port| {
                let client = Bridge::client(2).ok()?;
                let start = Instant::now();
                while start.elapsed() < Duration::from_secs(15) && !bridge.stopping.load(Ordering::SeqCst) {
                    if client.get(format!("http://127.0.0.1:{port}/health"))
                        .header("X-PyLake-Session", &token).send()
                        .is_ok_and(|response| response.status().is_success()) { return Some(port); }
                    thread::sleep(Duration::from_millis(150));
                }
                None
            });
            if let Some(port) = ready {
                let mut state = bridge.status.lock().unwrap();
                state.port = Some(port);
                state.token = token;
                state.error = None;
            } else {
                bridge.status.lock().unwrap().error = Some("Local engine did not become ready".into());
                bridge.kill_child();
            }
            let running_since = Instant::now();
            while !bridge.stopping.load(Ordering::SeqCst) {
                let exited = bridge.child.lock().unwrap().as_mut()
                    .is_none_or(|child| child.try_wait().is_ok_and(|exit| exit.is_some()));
                if exited { break; }
                thread::sleep(Duration::from_millis(500));
            }
            bridge.kill_child();
            {
                let mut state = bridge.status.lock().unwrap();
                state.port = None;
                state.token.clear();
                if !bridge.stopping.load(Ordering::SeqCst) { state.error = Some("Local engine stopped; restarting".into()); }
            }
            failures = if running_since.elapsed() > Duration::from_secs(60) { 1 } else { failures + 1 };
            if failures >= 3 {
                bridge.status.lock().unwrap().error = Some("Local engine stopped repeatedly; see sidecar.log".into());
                break;
            }
            thread::sleep(Duration::from_secs(1u64 << failures));
        }
    });
}

fn valid_id(value: String) -> Result<String, String> {
    uuid::Uuid::parse_str(&value).map(|id| id.to_string()).map_err(|_| "Invalid identifier".into())
}

#[tauri::command]
pub fn engine_status(bridge: State<'_, Arc<Bridge>>) -> Value {
    let status = bridge.status.lock().unwrap();
    json!({"ready": status.port.is_some(), "error": status.error})
}

#[tauri::command]
pub async fn list_workspaces(bridge: State<'_, Arc<Bridge>>) -> Result<Value, String> {
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.request("GET", "/workspaces", None)).await.map_err(|_| "Local task stopped")?
}

#[tauri::command]
pub async fn create_workspace(bridge: State<'_, Arc<Bridge>>, name: String) -> Result<Value, String> {
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.request("POST", "/workspaces", Some(json!({"name": name})))).await.map_err(|_| "Local task stopped")?
}

#[tauri::command]
pub async fn rename_workspace(bridge: State<'_, Arc<Bridge>>, workspace_id: String, name: String) -> Result<Value, String> {
    let workspace_id = valid_id(workspace_id)?;
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.request("PATCH", &format!("/workspaces/{workspace_id}"), Some(json!({"name": name})))).await.map_err(|_| "Local task stopped")?
}

#[tauri::command]
pub async fn list_datasets(bridge: State<'_, Arc<Bridge>>, workspace_id: String) -> Result<Value, String> {
    let workspace_id = valid_id(workspace_id)?;
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.request("GET", &format!("/workspaces/{workspace_id}/datasets"), None)).await.map_err(|_| "Local task stopped")?
}

#[tauri::command]
pub async fn preview_dataset(bridge: State<'_, Arc<Bridge>>, workspace_id: String, dataset_id: String) -> Result<Value, String> {
    let workspace_id = valid_id(workspace_id)?;
    let dataset_id = valid_id(dataset_id)?;
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.request("GET", &format!("/workspaces/{workspace_id}/datasets/{dataset_id}/preview"), None)).await.map_err(|_| "Local task stopped")?
}

#[tauri::command]
pub async fn run_sql(bridge: State<'_, Arc<Bridge>>, workspace_id: String, sql: String) -> Result<Value, String> {
    let workspace_id = valid_id(workspace_id)?;
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.request("POST", &format!("/workspaces/{workspace_id}/sql"), Some(json!({"sql": sql})))).await.map_err(|_| "Local task stopped")?
}

#[tauri::command]
pub async fn query_history(bridge: State<'_, Arc<Bridge>>, workspace_id: String) -> Result<Value, String> {
    let workspace_id = valid_id(workspace_id)?;
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.request("GET", &format!("/workspaces/{workspace_id}/sql/history"), None)).await.map_err(|_| "Local task stopped")?
}

#[tauri::command]
pub async fn export_results(bridge: State<'_, Arc<Bridge>>, workspace_id: String, sql: String, format: String) -> Result<Value, String> {
    let workspace_id = valid_id(workspace_id)?;
    if format != "csv" && format != "parquet" { return Err("Invalid export format".into()); }
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.export(&workspace_id, &sql, &format)).await.map_err(|_| "Local task stopped")?
}

#[tauri::command]
pub async fn import_dataset(bridge: State<'_, Arc<Bridge>>, workspace_id: String) -> Result<Value, String> {
    let workspace_id = valid_id(workspace_id)?;
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.import(&workspace_id)).await.map_err(|_| "Local task stopped")?
}
