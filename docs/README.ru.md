# Как запустить Vestigraf

1. Установи Node.js версии 22 или новее. В терминале проверь `node -v`.
2. На GitHub нажми **Code > Download ZIP**, распакуй архив и открой папку с `package.json`.
3. Запусти демо. На Windows в PowerShell используй `npm.cmd run demo`. На Linux и macOS используй `npm run demo`.
4. Открой файл `out/demo/report.html`. Команда создаёт также JSON, Markdown и манифест SHA-256. Ничего дополнительно устанавливать не нужно.

В демо четыре вымышленные публикации. Две повторяют одну и ту же заметку, поэтому считаются одной группой. Для утверждения о пандусе есть противоречие, а цитаты о вечернем персонале нет в снимке.

Без npm можно запустить так, одинаково во всех трёх системах:

```sh
node src/cli.js analyze examples/transit/case.json out/demo-2
node src/cli.js verify examples/transit/case.json out/demo-2/manifest.json
node --test
```

Если папка отчёта уже существует, укажи новое имя. Старые отчёты не перезаписываются. Для своих документов скопируй папку примера, положи сохранённые TXT-файлы в `sources/` и измени `case.json`. URL хранятся только как ссылки на происхождение документов. Команды `analyze` и `verify` не открывают ссылки и не отправляют данные наружу.


## Поиск по темам

Открытые каталоги без API-ключей:

```sh
node src/cli.js search "общественный транспорт" --lang ru --limit 3
```

Поиск только по локальному JSON-экспорту одного публичного канала Telegram:

```sh
node src/cli.js search "public transport" --telegram-archive examples/telegram-public-demo.json --offline
```

Вместо примера укажи файл экспорта публичного канала из Telegram Desktop. Экспорт всего аккаунта и личные чаты не поддерживаются. Убери `--offline`, если нужны результаты публичных каталогов и Telegram в одном JSON. В интернет уйдёт только тема, не файл Telegram. Для сохранения добавь `--out search.json`. Существующий JSON не перезаписывается.


## Две части проекта: JavaScript и Python

JavaScript отвечает за поисковые команды, шлюз Telegram и генерацию отчёта. После `npm run demo` (на Windows: `npm.cmd run demo`) можно отдельно проверить JSON-отчёт на Python 3.10 или новее:

- **Windows:** `py -3 tools/audit_bundle.py examples/transit/case.json out/demo`
- **Linux и macOS:** `python3 tools/audit_bundle.py examples/transit/case.json out/demo`

Проверка сверяет SHA-256 исходных файлов и строки, на которых найдены цитаты. Она не требует сторонних библиотек и не отправляет данные в сеть. HTML и Markdown этим скриптом не проверяются. Схема находится в [README](../README.md#architecture).

## Telegram

[Инструкция по запуску через Docker и n8n](telegram-n8n.md#по-русски-запуск). Для своего экземпляра бота нужен токен BotFather. Офлайн-демо работает без Telegram и Docker.
