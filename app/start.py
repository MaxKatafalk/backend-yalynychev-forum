import os
import subprocess
import sys
from pathlib import Path
from secrets import token_urlsafe

from dotenv import load_dotenv


def main():
    load_dotenv()
    if not os.getenv("JWT_SECRET"):
        path = Path("/data/jwt_secret")
        if not path.exists():
            path.write_text(token_urlsafe(48), encoding="utf-8")
            path.chmod(0o600)
        os.environ["JWT_SECRET"] = path.read_text(encoding="utf-8").strip()

    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
    if os.getenv("ADMIN_USERNAME") and os.getenv("ADMIN_PASSWORD"):
        subprocess.run([sys.executable, "-m", "app.create_admin"], check=True)

    os.execvp(sys.executable, [
        sys.executable, "-m", "uvicorn", "app.main:app",
        "--host", "0.0.0.0", "--port", "8000", "--no-access-log",
    ])


if __name__ == "__main__":
    main()
