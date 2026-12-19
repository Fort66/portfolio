/mnt/Teacher/IT-TOP/portfolio/.venv/bin/python /mnt/Teacher/IT-TOP/portfolio/app.py --export

https://fort66.github.io/portfolio/



Твой порядок действий при любом обновлении сайта:

1. Вносишь изменения (правишь тексты/проекты в базе SQLite instance/portfolio.db, меняешь код или фото).
2. Запускаешь скрипт export_static.py (кнопкой Run ▶ в VS Code) — он обновит portfolio.json и пересоберёт актуальную папку docs/.
3. Делаешь Commit и нажимаешь Sync Changes (Push) в VS Code.
Через 1–2 минуты после отправки изменений сайт на https://github.io обновится автоматически.