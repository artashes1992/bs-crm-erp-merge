# CRM + 1С: клиенты без дублей

`GET /api/clients` — забирает все страницы CRM и 1С (токен в заголовке `X-Auth-Token`, берётся из переменной окружения `BS_TOKEN` на Vercel, в коде его нет), нормализует телефоны в `+7XXXXXXXXXX` и email в lowercase, отбрасывает записи без контактов и спам (`status: spam`), находит служебные контакты (контакт связывает 3+ разных клиентов) и объединяет остальное транзитивно через union-find по общим телефонам и email.

Живой URL: https://bs-test-five.vercel.app/api/clients

Локально: `BS_TOKEN=... node run.mjs`
