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
                field = dialog.child_window(auto_id="1148", control_type="Edit")
                if not field.exists(timeout=0.2):
                    continue
                field.set_edit_text(args.path)
                dialog.child_window(auto_id="1", control_type="Button").click_input()
                print(f"Selected file through native dialog: {args.path}")
                return
            except Exception:
                continue
        time.sleep(0.2)
    raise SystemExit("Windows file dialog did not expose its filename field")


if __name__ == "__main__":
    main()
