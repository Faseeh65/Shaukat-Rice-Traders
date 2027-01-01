"""Recreate the training build under a fresh directory using cached packages, with no business data."""
from pathlib import Path
import os
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory


def main():
    root = Path(__file__).resolve().parent
    review = root / ".review"
    wheels = review / "wheels"
    if not wheels.is_dir():
        raise SystemExit("Run python -m pip download --only-binary=:all: --dest .review/wheels -r requirements.txt")
    npm = shutil.which("npm.cmd" if os.name=="nt" else "npm")
    if not npm:
        raise SystemExit("npm is required.")
    # Keep parent node_modules and parent Next.js lockfiles outside the resolver's search path.
    with TemporaryDirectory(prefix="rice-acceptance-") as folder:
        target = Path(folder)
        for name in ("app","web","public","demo_art","database"):
            shutil.copytree(root/name,target/name,ignore=shutil.ignore_patterns("__pycache__"))
        for pattern in ("*.py","*.mjs","proxy.ts","requirements.txt","package.json","package-lock.json","tsconfig.json"):
            for source in root.glob(pattern):
                shutil.copy2(source,target/source.name)
        env=dict(os.environ, NEXT_TELEMETRY_DISABLED="1",PYTHONNOUSERSITE="1")
        env.pop("PYTHONPATH",None)
        def run(*args):
            subprocess.run(args,cwd=target,env=env,check=True)
        # The host pip can install directly into this disposable interpreter.
        # Avoid bootstrapping a second copy of pip with ensurepip.
        run(sys.executable,"-m","venv","--without-pip","env")
        python = target / ("env/Scripts/python.exe" if os.name=="nt" else "env/bin/python")
        pip = (sys.executable, "-m", "pip", "--python", python)
        run(*pip,"install","--no-index","--find-links",wheels,"-r","requirements.txt")
        run(*pip,"check")
        run(npm,"ci","--offline","--ignore-scripts","--no-audit","--no-fund")
        run(npm,"run","build")
        run(npm,"run","check")
        run(npm,"test")
        run(python,"-m","unittest","-q")
        if (target/"instance").exists():
            raise RuntimeError("Unexpected persistent store")
        print("T-24 clean workspace passed")


if __name__=="__main__":
    main()
