/**
 * Copy for the plugin. The GUI SDK requires an `en` map and fills every
 * missing key from it, so `en` repeats the Russian text on purpose: the
 * interface is Russian-only for now.
 */
const ru = {
  title: "Настройка агентов",
  description: "Глобальные и проектные файлы, которые определяют поведение агентов OpenCode.",

  "command.open": "Открыть настройку агентов",
  "command.group": "Настройка",
  "panel.title": "Настройка агентов",
  "menu.open": "Настройка агентов",

  "scope.global": "Глобальные",
  "scope.project": "Текущий проект",

  "category.config": "Конфигурация",
  "category.instructions": "Инструкции",
  "category.agents": "Агенты",
  "category.skills": "Skills",
  "category.commands": "Команды",

  "context.open": "Открыть в проводнике",
  "context.failed": "Не удалось открыть в проводнике",
  "context.desktopOnly": "Проводник доступен только в OpenCode Desktop",

  "tree.loading": "Читаю список файлов…",
  "tree.empty": "Файлов нет",
  "tree.scopeEmpty": "В этой области пока нет файлов.",
  "tree.truncated": "Показаны первые 500 файлов в категории — список обрезан.",

  "details.empty.title": "Файл не выбран",
  "details.empty.text": "Выберите файл в дереве, чтобы открыть его содержимое.",
  "details.missing": "Файл больше не найден после обновления списка.",

  "editor.loading": "Читаю файл…",
  "editor.save": "Сохранить",
  "editor.saving": "Сохраняю…",
  "editor.revert": "Отменить изменения",
  "editor.reload": "Перечитать с диска",
  "editor.saveHint": "Ctrl+S — сохранить",
  "editor.unsaved": "Есть несохранённые изменения",
  "editor.saved": "Файл сохранён",
  "editor.errorTitle": "Не удалось выполнить операцию",
  "editor.conflict.title": "Файл изменён на диске",
  "editor.conflict.text":
    "Содержимое или время изменения не совпадают с моментом открытия. Перечитайте файл, чтобы не потерять чужие правки, или перезапишите его текущим текстом.",
  "editor.conflict.force": "Перезаписать",
  "editor.discard.title": "Несохранённые изменения",
  "editor.discard.text": "Открыть другой файл без сохранения текущих правок?",
  "editor.discard.confirm": "Открыть без сохранения",
  "editor.discard.cancel": "Остаться",

  "create.button": "Создать файл",
  "create.title": "Новый файл",
  "create.description.global":
    "Файл появится в глобальной конфигурации OpenCode и будет действовать во всех проектах.",
  "create.description.project":
    "Файл появится в каталоге .opencode текущего проекта и будет действовать только в нём.",
  "create.kind": "Тип файла",
  "create.name": "Имя",
  "create.namePlaceholder": "например, reviewer",
  "create.nameHint": "Буквы, цифры, дефис и подчёркивание, до 48 символов.",
  "create.descriptionField": "Краткое описание",
  "create.descriptionPlaceholder": "Что делает этот файл",
  "create.descriptionHint": "Одна строка для frontmatter description.",
  "create.path": "Файл будет создан",
  "create.submit": "Создать",
  "create.done": "Файл создан",
  "create.invalidName":
    "Имя может содержать буквы, цифры, дефис и подчёркивание и не может быть пустым.",
  "create.discard.text":
    "Текущий файл содержит несохранённые изменения. Открыть окно создания нового файла без сохранения?",
  "create.discard.confirm": "Продолжить без сохранения",
  "create.detail": "Технические подробности",

  "kind.agent": "Агент",
  "kind.skill": "Skill",
  "kind.command": "Команда",
  "kind.instructions": "Инструкции (AGENTS.md)",

  "delete.button": "Удалить файл",
  "delete.hint.dirty": "Сначала сохраните или отмените изменения",
  "delete.hint.config": "Конфигурационные файлы удалить нельзя",
  "delete.confirm.title": "Удалить файл?",
  "delete.confirm.text":
    "Файл будет удалён безвозвратно: без корзины и резервной копии.",
  "delete.confirm.skill":
    "Файл SKILL.md будет удалён безвозвратно. Папка Skill останется на диске пустой, плагин её не удаляет.",
  "delete.confirm.action": "Удалить",
  "delete.done": "Файл удалён",
  "delete.conflict.title": "Файл изменён на диске",
  "delete.conflict.text":
    "Содержимое или время изменения не совпадают с моментом открытия. Удаление остановлено, чтобы не потерять чужие правки.",
  "delete.conflict.force": "Удалить всё равно",
  "delete.conflict.confirmTitle": "Удалить изменённый файл?",
  "delete.conflict.confirmText":
    "Файл был изменён вне плагина. Удалить его всё равно? Действие нельзя отменить.",
  "delete.conflict.confirmSkill":
    "Файл SKILL.md был изменён вне плагина. Удалить его всё равно? Действие нельзя отменить, папка Skill останется на диске пустой.",
  "delete.conflict.action": "Удалить безвозвратно",

  "error.projectNotAllowed": "Эта папка не входит в список известных проектов OpenCode.",
  "error.projectRejected":
    "Домашний каталог, его родительские папки и каталог глобальной конфигурации не сканируются как проект.",
  "error.projectMissing": "Каталог проекта не найден.",
  "error.invalidDirectory": "Внутренняя ошибка: передан не абсолютный путь.",
  "error.sidecarUnavailable":
    "Локальный сервер OpenCode недоступен, поэтому список проектов проверить нельзя.",
  "error.projectListFailed": "Не удалось получить список проектов у локального сервера OpenCode.",
  "error.fileNotAllowed": "Этот файл не входит в найденные файлы выбранной области.",
  "error.fileNotFile": "Путь больше не указывает на обычный файл.",
  "error.fileTooLarge": "Файл больше 1 МБ — плагин не открывает такие файлы.",
  "error.unsupportedEncoding": "Файл не в кодировке UTF-8 или содержит двоичные данные.",
  "error.fileMissing": "Файл не найден на диске.",
  "error.readFailed": "Не удалось прочитать файл.",
  "error.writeFailed": "Не удалось сохранить файл.",
  "error.conflict": "Файл изменился на диске.",
  "error.fileExists": "Файл с таким именем уже существует.",
  "error.invalidName": "Недопустимое имя файла.",
  "error.invalidDescription": "Описание должно быть одной строкой до 200 символов.",
  "error.createFailed": "Не удалось создать файл.",
  "error.deleteFailed": "Не удалось удалить файл.",
  "error.configNotDeletable":
    "Конфигурационные файлы нельзя удалить, их можно только редактировать.",
  "error.generic": "Не удалось прочитать список файлов. Попробуйте обновить.",
  "error.bridgeStale":
    "Связь с плагином устарела после перезагрузки. Перезапустите OpenCode Desktop и повторите.",

  "bridge.check": "Проверить связь с main-процессом",
  "bridge.checking": "Проверяю…",
  "bridge.ok": "Main-процесс отвечает",
  "bridge.error": "Main-процесс не отвечает",

  "settings.status": "Состояние",
  "settings.status.title": "Плагин загружен",
  "settings.status.description":
    "Этап 5: обнаружение файлов, просмотр, редактирование, создание и удаление.",
  "settings.discovery": "Обнаружение файлов",
  "settings.discovery.title": "Глобальные файлы",
  "settings.discovery.description":
    "Список читается в main-процессе: пути, размер и время изменения. Содержимое читается только при выборе файла.",
  "settings.discovery.sources": "Что ищется",
  "settings.discovery.sources.description":
    "opencode.json(c), AGENTS.md, agents/, skills/, commands/. Skills — файлы *.md в корне и вложенные SKILL.md.",
  "settings.discovery.project": "Проектная область",
  "settings.discovery.project.description":
    "Открывается в боковой панели сессии. Сканируются только известные проекты OpenCode; домашний каталог и глобальная конфигурация исключены.",
  "settings.editor": "Редактор",
  "settings.editor.format": "Формат",
  "settings.editor.format.description":
    "CodeMirror 6, UTF-8. BOM и переводы строк (LF или CRLF) сохраняются при записи.",
  "settings.editor.conflict": "Защита от конфликтов",
  "settings.editor.conflict.description":
    "Перед записью SHA-256 и время изменения сверяются с последним чтением. При расхождении нужна явная перезапись.",
  "settings.editor.limits": "Ограничения",
  "settings.editor.limits.description":
    "Один файл до 1 МБ, только UTF-8. Плагин не создаёт резервные копии и не переименовывает файлы.",
  "settings.files": "Создание и удаление",
  "settings.files.create": "Создание файлов",
  "settings.files.create.description":
    "Агент, skill, команда и AGENTS.md создаются с frontmatter и краткими инструкциями. Новый файл сразу открывается в редакторе.",
  "settings.files.delete": "Удаление файлов",
  "settings.files.delete.description":
    "Удалить можно открытый файл, кроме конфигурации. Удаление безвозвратное, с проверкой SHA-256 и времени изменения; пустая папка Skill остаётся на диске.",
  "settings.surface": "Где открывается",
  "settings.surface.panel": "Боковая панель сессии",
  "settings.surface.panel.description":
    "Команда «Открыть настройку агентов» в палитре, /agents или пункт «+» в панели сессии.",
  "settings.surface.settings": "Страница Settings",
  "settings.surface.settings.description": "Открывается командой, когда сессия не выбрана.",
  "settings.bridge": "Связь с main-процессом",
  "settings.bridge.description": "Проверка типизированного IPC-канала плагина.",
  "settings.version": "Версия приложения",
  "settings.pluginVersion": "Версия плагина",

  "common.refresh": "Обновить",
  "common.retry": "Повторить",
  "common.cancel": "Отмена",
} as const

const messages: Record<string, string> = { ...ru }

export const i18n = {
  ru: messages,
  en: messages,
}
