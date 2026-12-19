"""Select a file in the installed app's Windows common dialog during CI acceptance."""

import argparse
import time

from pywinauto import Desktop


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pid", type=int, required=True)
    parser.add_argument("--path", required=True)
    args = parser.parse_args()
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        dialogs = Desktop(backend="uia").windows(class_name="#32770", process=args.pid)
        for dialog in dialogs:
            try:
                fields = dialog.descendants(control_type="Edit")
                if not fields:
                    continue
                if "Save" in dialog.window_text():
                    print(f"Dialog={dialog.window_text()!r} edits={[(item.element_info.automation_id, item.window_text(), item.parent().window_text(), item.parent().element_info.control_type) for item in fields]}", flush=True)
                field = next((item for item in fields if item.window_text().startswith("pylake-results.")), None)
                if field is None:
                    field = next((item for item in fields if item.element_info.automation_id == "1148"), fields[-1])
                if "Save" in dialog.window_text():
                    field.set_focus()
                    field.type_keys("^a", set_foreground=True)
                    field.type_keys(args.path, with_spaces=True, set_foreground=True)
                    print(f"Filename after typing={field.get_value()!r}", flush=True)
                else:
                    field.set_edit_text(args.path)
                buttons = dialog.descendants(control_type="Button")
                if "Save" in dialog.window_text():
                    print(f"Buttons={[(item.element_info.automation_id, item.window_text(), item.parent().window_text()) for item in buttons]}", flush=True)
                confirm = next((item for item in buttons if item.element_info.automation_id == "1"), None)
                if confirm is None:
                    confirm = next((item for item in buttons if item.window_text().replace("&", "") in {"Open", "Save"}), None)
                if confirm is None:
                    continue
                selected_field = field.element_info.automation_id
                selected_button = confirm.window_text()
                confirm.click_input()
                time.sleep(0.5)
                active_titles = [item.window_text() for item in Desktop(backend="uia").windows(class_name="#32770", process=args.pid)]
                print(f"Dialog titles after click={active_titles!r}", flush=True)
                print(f"Selected file through native dialog: {args.path}; field={selected_field!r}; button={selected_button!r}")
                return
            except Exception:
                continue
        time.sleep(0.2)
    for window in Desktop(backend="uia").windows():
        try:
            if window.process_id() == args.pid or window.class_name() == "#32770":
                print(
                    f"Window pid={window.process_id()} class={window.class_name()!r} "
                    f"title={window.window_text()!r} controls="
                    f"{[(child.element_info.control_type, child.element_info.automation_id, child.window_text()) for child in window.descendants() if child.element_info.control_type in {'Edit', 'Button'}]}",
                    flush=True,
                )
        except Exception as error:
            print(f"Unable to inspect dialog: {error}", flush=True)
    raise SystemExit("Windows file dialog did not expose its filename field")


if __name__ == "__main__":
    main()
