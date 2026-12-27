"""Build and verify the public ZIP using Python and Node.js, without third-party packages."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent.parent
FILES = (
    "manifest.json", "background.js", "policy.js", "config.js", "focus.js",
    "player-id.js", "youtube.js", "youtube-guard.js", "channels.js", "guard.js", "home.html", "home.css", "home.js", "social.html", "rules.json",
)


def node(*args, cwd=ROOT):
    subprocess.run(["node", *args], cwd=cwd, check=True)


def main():
    node("--test", *(str(p) for p in sorted((ROOT / "tests").glob("*.test.js"))))
    node("scripts/validate.mjs")
    empty_check = "if(require('./policy.js').creators.length) throw Error('Release defaults must be empty')"
    node("-e", empty_check)
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    archive = ROOT / "releases" / f"bilibili-study-guard-v{manifest['version']}.zip"
    archive.parent.mkdir(exist_ok=True)
    if archive.exists():
        raise FileExistsError(f"Move the previous archive aside before rebuilding: {archive}")
    # Verify the temporary archive before creating the final, exclusive output.
    with tempfile.TemporaryDirectory(prefix="bsg-package-") as temporary:
        temporary = Path(temporary)
        candidate = temporary / "release.zip"
        with zipfile.ZipFile(candidate, "x", zipfile.ZIP_DEFLATED) as package:
            for name in FILES:
                package.write(ROOT / name, name)
        unpacked = temporary / "unpacked"
        with zipfile.ZipFile(candidate) as package:
            assert sorted(package.namelist()) == sorted(FILES), "Unexpected ZIP entries"
            assert package.testzip() is None, "ZIP integrity failure"
            package.extractall(unpacked)
        for name in FILES:
            assert (ROOT / name).read_bytes() == (unpacked / name).read_bytes(), name
        packed_manifest = json.loads((unpacked / "manifest.json").read_text(encoding="utf-8"))
        assert packed_manifest["version"] == manifest["version"]
        node("-e", empty_check + "; require('./config.js'); require('./focus.js')", cwd=unpacked)
        for name in FILES:
            if name.endswith(".js"):
                node("--check", name, cwd=unpacked)
        with archive.open("xb") as output:
            output.write(candidate.read_bytes())
    print(f"Verified release archive: {archive}")
    print(f"SHA256: {hashlib.sha256(archive.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
