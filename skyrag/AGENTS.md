This project is finished and tested. Do not rewrite, restyle or refactor it.
- Read a file only when you need it to fix an error. Make the smallest possible change.
- Never print, log or commit anything from .env.
- After any Python change, run: python -m pytest -q test_project.py
- After adding a new Tailwind class, run: npx @tailwindcss/cli@4 -i input.css -o static/styles.css
