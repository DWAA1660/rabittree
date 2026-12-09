import glob
import json
import os
import pathlib
import re
import subprocess
import tempfile
import time

def command(*cmd, timeout=120, env=None):
    return subprocess.run(cmd, check=True, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          timeout=timeout, env=env).stdout.strip()

def sim(*args, timeout=120, env=None):
    return command("xcrun", "simctl", *args, timeout=timeout, env=env)

app_id = "com.rabbittree.app"
runtime = "com.apple.CoreSimulator.SimRuntime.iOS-18-5"
device_type = "com.apple.CoreSimulator.SimDeviceType.iPhone-16"
available = json.loads(sim("list", "runtimes", "available", "--json"))["runtimes"]
assert any(r["identifier"] == runtime and r["isAvailable"] for r in available), "Expected Xcode 16.4 iOS 18.5"
simulator = sim("create", "Disposable RabbitTree calendar fixture", device_type, runtime)
assert re.fullmatch(r"[0-9A-Fa-f-]{36}", simulator)

try:
    packages = glob.glob("native-artifacts/*-simulator.zip")
    assert len(packages) == 1, "Expected one simulator package"
    with tempfile.TemporaryDirectory(prefix="ios-calendar-fixture-") as unpacked:
        command("ditto", "-x", "-k", packages[0], unpacked)
        package = str(pathlib.Path(unpacked, "App.app"))
        assert command("plutil", "-extract", "CFBundleIdentifier", "raw", "-o", "-",
                       str(pathlib.Path(package, "Info.plist"))) == app_id
        sim("boot", simulator, timeout=60)
        sim("bootstatus", simulator, "-b", timeout=160)
        print("Disposable iOS 18.5 simulator booted", flush=True)
        settings = sim("launch", simulator, "com.apple.Preferences", timeout=100)
        assert re.fullmatch(r"com\.apple\.Preferences:\s*[1-9]\d*", settings)
        print("Apple Settings launched", flush=True)
        sim("install", simulator, package, timeout=120)
        print("RabbitTree simulator package installed", flush=True)
        child = dict(os.environ, SIMCTL_CHILD_RABBITTREE_IOS_CALENDAR_FIXTURE="1")
        rabbit = sim("launch", simulator, app_id, timeout=120, env=child)
        assert re.fullmatch(r"com\.rabbittree\.app:\s*[1-9]\d*", rabbit)
        print("RabbitTree simulator package launched", flush=True)
        container = sim("get_app_container", simulator, app_id, "data", timeout=30)
        evidence = pathlib.Path(container, "Documents", "calendar-fixture-result.json")
        for _ in range(68):
            if evidence.is_file():
                break
            time.sleep(1)
        assert evidence.is_file(), "Installed test app did not produce fixture evidence"
        results = json.loads(evidence.read_text())
        print(json.dumps(results, ensure_ascii=True))
        assert "error" not in results and results.get("nativeSheetPresented") is True
        assert results.get("appPublicRouteActivated") is True and results.get("filename") == "rabbittree-show.ics"
        assert 0 < results.get("bytes", 0) < 65536
finally:
    for cleanup in [("shutdown", simulator), ("delete", simulator)]:
        try:
            sim(*cleanup, timeout=30)
        except (subprocess.SubprocessError, OSError) as error:
            if cleanup[0] == "delete":
                raise RuntimeError("Could not delete the disposable iOS simulator") from error
