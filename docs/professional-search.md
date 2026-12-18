# Professional publications

## В Telegram

Когда [сценарий n8n](telegram-n8n.md) уже запущен, отправь в личном чате с ботом:

```
/professional Айда Мысал | Университет Пример | university.example
```

Имя и домен в примере вымышлены. Первые две части обязательны. В третьей можно указать официальный домен организации без `https://` и без пути. Бот даст ссылки для ручного поиска профиля и интервью только по указанному домену. Сам эти страницы не открывает и не утверждает, что профиль нашёлся.

## Без Telegram

```sh
node src/cli.js professional "Aida Example" "Example University" university.example
```

Команда одинакова на Windows, Linux и macOS с Node.js 22+. Для тестов выполни `node --test`.

## What qualifies as a match

- [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) and [DataCite](https://support.datacite.org/docs/how-do-i-set-up-a-query-with-the-datacite-api-to-search-the-metadata-catalogue-for-affiliation-information) are searched for publication metadata. No account keys are needed.
- An exact normalized name and exact institution must appear on the same contributor entry. An affiliation listed for a co-author does not count.
- Initials, other affiliations and ambiguous duplicate names within a publication are not returned as matches. The report shows exclusion counts without listing unrelated authors. Duplicate DOIs are merged.
- A result can still refer to a different person with the same name at the same institution. Affiliation dates are not checked and are not a claim of current employment. Provider failures are shown separately from a search with no matches.
- Searches send the professional name and institution to the catalogs. They do not ask for social handles, personal identifiers or contact details.
