"""
markdown_sections.py — безопасная замена тела одного раздела Markdown.

Что это:
    Вспомогательный Python-скрипт из набора инструментов .specify. Он находит
    в Markdown-документе ровно один заголовок ATX (#, ##, …) по его якорю
    (anchor в стиле GitHub) и заменяет только тело этого раздела — от строки
    после заголовка до следующего заголовка того же или более высокого уровня.
    Остальной текст документа не переписывается.

Зачем нужно:
    Скрипты спецификаций и шаблонов должны обновлять отдельные разделы
    (например, «Plan» или «Tasks») в существующих файлах, не затрагивая
    пользовательский текст, YAML front matter, блоки кода и комментарии.
    Селектор-якорь устойчивее к изменению нумерации/порядка разделов и
    однозначно определяет цель; при отсутствии или неоднозначности совпадений
    скрипт завершается с диагностикой, а не портит файл.

Как используется:
    Импортом:  from markdown_sections import replace_section, validate_section_selector
    Из CLI:    python markdown_sections.py <selector> <replacement-file> \
                   --preset <preset> --artifact <artifact> \
                   [--input file.md] [--output out.md] [--selector-base64]
    Без --input читает Markdown из stdin, без --output пишет результат в stdout.
    --selector-base64 позволяет передать не-ASCII/сложный якорь в base64.

Что даёт в итоге:
    - идемпотентную точечную замену раздела с сохранением BOM, переводов строк
      (LF/CRLF), front matter, ограждённых блоков кода (```/~~~) и HTML-комментариев;
    - понятные ошибки SECTION_NOT_FOUND / SECTION_AMBIGUOUS с кандидатами и
      подсказкой, что делать (JSON в тексте исключения);
    - код возврата 0 при успехе и 2 при ошибке (CLI).
"""

from __future__ import annotations

import base64
import json
import re
import unicodedata
from pathlib import Path
from typing import TypedDict


# Кандидат для диагностики: человекочитаемый заголовок и его номер строки (1-based).
class SectionCandidate(TypedDict):
    heading: str
    line: int


# Полная структура диагностической ошибки, которую CLI печатает в stderr как JSON:
# код (SECTION_NOT_FOUND / SECTION_AMBIGUOUS), контекст вызова (preset,
# contribution — путь к файлу замены, artifact — целевой артефакт), селектор,
# число совпадений, список кандидатов и текстовая подсказка по исправлению.
class SectionDiagnostic(TypedDict):
    code: str
    preset: str
    contribution: str
    artifact: str
    selector: str
    match_count: int
    candidates: list[SectionCandidate]
    remediation: str


class SectionReplacementError(ValueError):
    """Селектор не нашёл ровно один подходящий заголовок раздела.

    Наследуется от ValueError и хранит details (SectionDiagnostic) в поле
    self.details для программной обработки. В текст сообщения кладётся тот же
    словарь в JSON с ensure_ascii=True — так ошибка безопасно выводится в
    консоль/лог в любой локали, а CLI ловит её как ValueError.
    """

    def __init__(self, details: SectionDiagnostic):
        self.details = details
        super().__init__(json.dumps(details, ensure_ascii=True))


def validate_section_selector(strategy: str, selector: object, *, present: bool) -> None:
    """Проверяет корректность селектора-якоря для стратегии replace-section.

    Что проверяется:
      - selector разрешён только при strategy == "replace-section"; при другой
        стратегии его наличие — ошибка (а не молчаливое игнорирование);
      - селектор должен быть непустой подключённой строкой в нижнем регистре;
      - допустимы только буквы/цифры (включая Unicode-категории L*, N*), дефис
        и подчёркивание — как в якорях заголовков GitHub; ведущий «#», пробелы
        и прочая пунктуация запрещены.

    Как используется: replace_section() вызывает её перед разбором документа,
    чтобы не искать заведомо невозможный якорь. Что даёт в итоге: раннюю и
    понятную ValueError вместо тихой смены стратегии или пустого результата.
    """
    if strategy != "replace-section":
        if present:
            raise ValueError("selector is only valid with strategy 'replace-section'")
        return
    if (
        not isinstance(selector, str)
        or not selector
        or selector != selector.lower()
        or any(
            char not in "-_" and unicodedata.category(char)[0] not in "LN"
            for char in selector
        )
    ):
        raise ValueError(
            "replace-section selector must be a non-empty lowercase anchor "
            "(letters, numbers, hyphens, underscores; no leading #)"
        )


# Инлайн-код в Markdown: одна или несколько обратных кавычек (`код`, ``a ` b``).
# Используется, чтобы не считать символы/ссылки внутри кода частью заголовка.
_CODE_SPAN = re.compile(r"(?<!`)(`+)(?!`)(.*?)(?<!`)\1(?!`)")
# Начало инлайн-ссылки [подпись](url...): захватывает только подпись, а url
# разбирается вручную в _link_labels (с учётом вложенных скобок и экранирования).
_INLINE_LINK = re.compile(r"\[([^\]]*)\]\(")


def _link_labels(text: str) -> str:
    """Заменяет инлайн-ссылки Markdown на их видимые подписи.

    Что делает: идёт по строке слева направо; инлайн-код ([`[label](url)`])
    копирует без изменений, а для [label](url) с вложенными скобками в url и
    экранированными символами оставляет только label. Нужна перед _anchor(),
    т.к. якорь заголовка в GitHub строится по видимому тексту ссылки, а не по
    её URL. Что даёт: правильные якоря для заголовков со ссылками/кодом.
    """
    parts: list[str] = []
    cursor = 0
    while cursor < len(text):
        code = _CODE_SPAN.match(text, cursor)
        if code:
            parts.append(code[0])
            cursor = code.end()
            continue
        link = _INLINE_LINK.match(text, cursor)
        if link:
            depth = 1
            end = link.end()
            while end < len(text) and depth:
                if text[end] == "\\":
                    end += 2
                    continue
                if text[end] == "(":
                    depth += 1
                elif text[end] == ")":
                    depth -= 1
                end += 1
            if depth == 0:
                parts.append(link[1])
                cursor = end
                continue
        parts.append(text[cursor])
        cursor += 1
    return "".join(parts)


def _anchor(text: str) -> str:
    """Строит GitHub-совместимый якорь из текста заголовка Markdown.

    Что делает:
      1. Через _link_labels оставляет от ссылок только подписи.
      2. Прячет содержимое инлайн-кода во временные токены, чтобы разметка
         внутри кода не вырезалась.
      3. Удаляет разметку выделения: *курсив*, **жирный**, ~~зачёркнутый~~;
         подчёркивания внутри слов (как в GitHub) не трогает.
      4. Возвращает инлайн-код обратно.
      5. Приводит к нижнему регистру, пробелы заменяет на «-», оставляет
         буквы/цифры любых алфавитов (L*, N*), дефисы и подчёркивания;
         остальную пунктуацию удаляет.

    Как используется: replace_section() сравнивает _anchor(заголовок) с
    селектором. Что даёт в итоге: поиск раздела по тому же якорю, который
    получается у ссылки на заголовок на GitHub.
    """
    text = _link_labels(text)
    # Stripping markup cannot create a token with more NULs than the input contains.
    prefix = "\0" * (text.count("\0") + 1)
    code_contents: list[str] = []

    def protect_code(match: re.Match[str]) -> str:
        code_contents.append(match[2])
        return f"{prefix}{len(code_contents) - 1}Z"

    text = _CODE_SPAN.sub(protect_code, text)
    text = re.sub(r"(\*{1,2}|~~)(.*?)\1", r"\2", text)
    while True:
        normalized = re.sub(r"(?<!\w)(_+)(?!_)(.*?)(?<!_)\1(?!\w)", r"\2", text)
        if normalized == text:
            break
        text = normalized
    text = re.sub(
        re.escape(prefix) + r"(\d+)Z",
        lambda match: code_contents[int(match[1])],
        text,
    )
    return "".join(
        "-" if char == " " else char
        for char in text.lower()
        if char in " -_" or unicodedata.category(char)[0] in "LN"
    )


# Для каждого найденного заголовка хранит кортеж:
#   (уровень #, очищенный текст заголовка, номер строки 1-based,
#    смещение начала строки в content, смещение конца строки в content).
# По этим смещениям потом вырезается и заменяется только тело раздела.
def replace_section(
    content: str,
    replacement: str,
    selector: str,
    *,
    preset: str,
    contribution: str,
    artifact: str,
) -> str:
    """Заменяет тело ровно одного раздела Markdown, не трогая остальной текст.

    Аргументы:
      content      — исходный Markdown (уже декодированный UTF-8, возможно с BOM);
      replacement  — новое тело раздела (без заголовка; переводы строк сохраняются);
      selector     — якорь заголовка-цели (результат _anchor, нижний регистр);
      preset, contribution, artifact — контекст вызова только для диагностики.

    Как работает:
      - сканирует строки, пропуская YAML front matter (--- в начале файла),
        ограждённые блоки кода (``` / ~~~ с учётом длины и символа),
        HTML-комментарии <!-- ... --> и многострочные заголовки-обманки;
      - собирает заголовки ATX (# … ######) с их якорями; закрывающие решётки
        и хвостовые пробелы отбрасываются;
      - ищет селектор среди заголовков: должно быть ровно одно совпадение,
        иначе бросает SectionReplacementError с JSON-диагностикой;
      - граница тела — следующий заголовок с уровнем <= уровня цели, либо конец
        файла; если replacement должен отделяться переводом строки от соседнего
        заголовка/конца файла, добавляет разделитель с учётом CRLF и BOM;
      - возвращает content[:начало тела] + replacement + content[конец тела:].

    Что даёт в итоге: точечное обновление раздела, безопасное для повторных
    запусков и не ломающее разметку/переводы строк/кодировку.
    """
    validate_section_selector("replace-section", selector, present=True)
    # Список найденных заголовков: (уровень, текст, строка, начало, конец).
    headings: list[tuple[int, str, int, int, int]] = []
    fence_marker = ""       # символ ограды кода (` или ~), пусто — вне блока
    fence_length = 0        # длина открывающей ограды: закрывающая должна быть >=
    in_html_comment = False # внутри <!-- ... --> не ищем заголовки
    # Scan past a UTF-8 BOM while keeping offsets in the original content.
    # BOM пропускаем при разборе, но смещения оставляем по исходному content.
    offset = 1 if content.startswith("\ufeff") else 0
    # YAML front matter начинается с --- в первой строке и заканчивается
    # следующей строкой ---; его содержимое заголовками не считается.
    metadata = re.match(r"---[ \t]*(?:\r\n|\r|\n)", content[offset:]) is not None
    # Идём по строкам вручную (с сохранением \r\n/\r/\n), чтобы точно знать
    # смещения начала и конца каждой строки для последующей нарезки content.
    for number, line in enumerate(
        re.findall(r"[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+", content[offset:]), 1
    ):
        start = offset
        offset += len(line)
        text = line.rstrip("\r\n")
        if metadata:
            if number > 1 and re.fullmatch(r"---[ \t]*", text):
                metadata = False
            continue
        # Внутри ограждённого блока кода ищем только закрывающую ограду:
        # тот же символ, длина не меньше открывающей, до 3 отступов.
        if fence_marker:
            closing = re.fullmatch(r" {0,3}(`+|~+)[ \t]*", text)
            if closing and closing[1][0] == fence_marker and len(closing[1]) >= fence_length:
                fence_marker = ""
            continue
        # HTML-комментарии могут быть многострочными: если строка открывает
        # комментарий и не закрывает его, пропускаем строки до строки с -->.
        if in_html_comment or re.match(r" {0,3}<!--", text):
            in_html_comment = "-->" not in text
            continue
        # Открытие блока кода: до 3 пробелов, 3+ одинаковых ` или ~.
        # У ограды из ` в строке открытия не должно быть других ` (иначе это
        # не открывающая ограда по правилам CommonMark).
        opening = re.match(r" {0,3}(`{3,}|~{3,})(.*)$", text)
        if opening and not (opening[1][0] == "`" and "`" in opening[2]):
            fence_marker, fence_length = opening[1][0], len(opening[1])
            continue
        # ATX-заголовок: 1–6 решёток в начале строки (до 3 пробелов отступа),
        # далее пробел/таб и текст; заголовок без текста тоже допустим.
        heading = re.fullmatch(r" {0,3}(#{1,6})(?:[ \t]+(.*?)|)[ \t]*", text)
        if heading:
            # Убираем необязательные закрывающие решётки (#, ##) и пробелы.
            title = re.sub(r"[ \t]+#+[ \t]*$", "", heading[2] or "").strip(" \t")
            headings.append((len(heading[1]), title, number, start, offset))

    # Ищем заголовки, чей GitHub-якорь совпадает с селектором.
    matches = [index for index, heading in enumerate(headings) if _anchor(heading[1]) == selector]
    if len(matches) != 1:
        # Нет совпадений или несколько — не угадываем: отдаём подробную ошибку.
        raise SectionReplacementError({
            "code": "SECTION_NOT_FOUND" if not matches else "SECTION_AMBIGUOUS",
            "preset": preset,
            "contribution": contribution,
            "artifact": artifact,
            "selector": selector,
            "match_count": len(matches),
            "candidates": [
                {"heading": headings[index][1], "line": headings[index][2]}
                for index in matches
            ],
            "remediation": (
                "Check the selector and current target headings."
                if not matches else "Make the target heading anchors unique."
            ),
        })

    index = matches[0]
    # Тело раздела начинается сразу после строки заголовка (body_start — offset
    # после её переводом строки) и заканчивается началом следующего заголовка
    # того же или более высокого уровня (меньший/равный номер #), либо EOF.
    level, _, _, _, body_start = headings[index]
    body_end = next(
        (heading[3] for heading in headings[index + 1:] if heading[0] <= level),
        len(content),
    )
    # Пограничные случаи с переводами строк:
    # 1) тело пустое и находится в конце файла без завершающего \n —
    #    отделяем replacement переводом строки, если он сам не начинается с него.
    if (
        replacement
        and body_start == len(content)
        and not content.endswith(("\n", "\r"))
        and not replacement.startswith(("\n", "\r"))
    ):
        last_newline = content.rfind("\n")
        separator = "\r\n" if last_newline > 0 and content[last_newline - 1] == "\r" else "\n"
        replacement = separator + replacement
    # 2) после тела идёт следующий заголовок — гарантируем, что replacement
    #    заканчивается переводом строки, иначе заголовок приклеится к тексту.
    if (
        replacement
        and body_end < len(content)
        and not replacement.endswith(("\n", "\r"))
    ):
        # Keep the following heading on its own line, using the line ending
        # that already precedes it in the target.
        replacement += "\r\n" if content.endswith("\r\n", 0, body_end) else content[body_end - 1]
    return content[:body_start] + replacement + content[body_end:]


def _main() -> int:
    """Точка входа CLI: разбирает аргументы, читает файлы, вызывает replace_section.

    Аргументы:
      selector             — якорь заголовка (или base64 от него с --selector-base64);
      replacement          — путь к файлу с новым телом раздела;
      --preset, --artifact — обязательный контекст для диагностики;
      --input/--output     — файлы входа/выхода (по умолчанию stdin/stdout);
      --selector-base64    — декодировать selector из base64 (UTF-8) для сложных якорей.

    Что делает: читает байты (UTF-8), декодирует, заменяет раздел, пишет
    результат байтами в output или stdout. OSError/UnicodeError/ValueError
    (включая SectionReplacementError) печатает в stderr и возвращает код 2.
    Что даёт в итоге: код 0 при успехе и 2 при ошибке — удобно для скриптов.
    """
    import argparse
    import sys

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("selector")
    parser.add_argument("replacement", type=Path)
    parser.add_argument("--preset", required=True)
    parser.add_argument("--artifact", required=True)
    parser.add_argument("--input", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--selector-base64", action="store_true")
    args = parser.parse_args()
    try:
        # Читаем/пишем именно байты UTF-8, чтобы не зависеть от локали и
        # сохранить исходные переводы строк; selector при необходимости
        # декодируем из base64 (удобно для не-ASCII заголовков в shell).
        content = args.input.read_bytes() if args.input else sys.stdin.buffer.read()
        result = replace_section(
            content.decode("utf-8"), args.replacement.read_bytes().decode("utf-8"),
            base64.b64decode(args.selector, validate=True).decode("utf-8")
            if args.selector_base64 else args.selector,
            preset=args.preset, contribution=str(args.replacement),
            artifact=args.artifact,
        ).encode("utf-8")
        if args.output:
            args.output.write_bytes(result)
        else:
            sys.stdout.buffer.write(result)
    except (OSError, UnicodeError, ValueError) as exc:
        # Ошибки чтения/кодировки/валидации и SectionReplacementError (JSON
        # с диагностикой) — в stderr без traceback, код возврата 2.
        print(str(exc), file=sys.stderr)
        return 2
    return 0


# Запуск только при непосредственном вызове файла; при импорте CLI не стартует.
if __name__ == "__main__":
    raise SystemExit(_main())
