from database import db


class Stack(db.Model):
    """Технология стека для 3D-карусели и модальной плашки."""

    __tablename__ = "stack"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(50), nullable=False, unique=True)
    # Категория: Backend / Database / Desktop
    category = db.Column(db.String(20), nullable=False)
    # Подробное описание опыта на русском (для модальной плашки)
    description = db.Column(db.Text, nullable=False)
    # Имя локального SVG-файла в static/icons/
    icon_name = db.Column(db.String(100), nullable=False)
    # Hex-цвет акцента (#RRGGBB)
    color = db.Column(db.String(7), nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "category": self.category,
            "description": self.description,
            "icon_name": self.icon_name,
            "color": self.color,
        }

    def __repr__(self):
        return f"<Stack {self.name} ({self.category})>"


class Project(db.Model):
    """Проект с GitHub для 3D-карусели проектов."""

    __tablename__ = "projects"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    # Описание проекта на русском
    description = db.Column(db.Text, nullable=False)
    # Теги технологий через запятую, например: "Python, FastAPI, SQLAlchemy"
    stack_tags = db.Column(db.String(255), nullable=False, default="")
    # Ссылка на репозиторий (nullable для заглушек «Скоро на GitHub»)
    github_url = db.Column(db.String(255), nullable=True)
    # True для 4 заглушек «Скоро на GitHub»
    is_placeholder = db.Column(db.Boolean, nullable=False, default=False)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "stack_tags": self.stack_tags,
            "github_url": self.github_url,
            "is_placeholder": self.is_placeholder,
        }

    def __repr__(self):
        return f"<Project {self.name}>"


class Contact(db.Model):
    """Контакт для футера (Telegram / VK / GitHub / Email)."""

    __tablename__ = "contacts"

    id = db.Column(db.Integer, primary_key=True)
    # Тип: Telegram / VK / GitHub / Email
    type = db.Column(db.String(50), nullable=False)
    # Отображаемый текст (ник, адрес и т.п.)
    label = db.Column(db.String(100), nullable=False)
    # Ссылка (https://… или mailto:…)
    url = db.Column(db.String(255), nullable=False)
    # True для Email: не открывать ссылку, а копировать в буфер обмена
    copy_only = db.Column(db.Boolean, nullable=False, default=False)
    # Имя локального SVG-файла в static/icons/
    icon_name = db.Column(db.String(100), nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "type": self.type,
            "label": self.label,
            "url": self.url,
            "copy_only": self.copy_only,
            "icon_name": self.icon_name,
        }

    def __repr__(self):
        return f"<Contact {self.type}: {self.label}>"
