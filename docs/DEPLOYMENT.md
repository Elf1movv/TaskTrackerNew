# Деплой: продовая инфраструктура

Этот файл описывает **фактическое состояние** продового сервера — что на
нём установлено, как настроено и как это переделать/повторить с нуля,
если сервер придётся пересоздать. Ничего секретного здесь не хранится
(пароли и ключи — только на самом сервере и в GitHub Secrets), но
структура и конфиги — да, специально, чтобы это не зависело от памяти
конкретного человека или AI-сессии.

## Инфраструктура

- **Провайдер**: HipHosting
- **IP**: `185.65.202.121`
- **ОС**: Ubuntu 24.04
- **Домен**: `mytracker.space` (+ `www.mytracker.space`), куплен на reg.ru,
  DNS — A-записи на `185.65.202.121`
- **HTTPS**: сертификат Let's Encrypt через certbot, автопродление
  настроено самим certbot (systemd-таймер), истекает 2026-12-14 (без
  действий с нашей стороны обновится сам заранее)

Никаких управляемых платформ (Vercel/Railway/Heroku и т.п.) — осознанный
выбор, см. `docs/ARCHITECTURE.md` и историю решений. Всё своё: приложение
и PostgreSQL — оба в Docker-контейнерах (с 2026-09-17), свой nginx на
своём VPS.

## Доступ

- Вход по SSH-ключу; root-логин отключён (`PermitRootLogin no`).
  Вход по паролю **выключен** (с 2026-11-08) своим файлом
  `/etc/ssh/sshd_config.d/00-mytracker.conf` (`PasswordAuthentication no`,
  `KbdInteractiveAuthentication no`). Почему отдельный файл: до этого вход по
  паролю был фактически включён — `50-cloud-init.conf` (создан `cloud-init`
  хостинга) задавал `yes` и читался раньше основного `sshd_config`, а в SSH
  побеждает первое значение. `00-…` читается первым и перекроет файл
  хостинга, даже если тот перепишут. Реальные значения: `sudo sshd -T`.
- Ключи с правом входа — `/home/deploy/.ssh/authorized_keys`: Mac
  владельца, CI-ключ GitHub Actions, Windows-ПК владельца (с 2026-11-07).
  Запасной вход без SSH — веб-консоль в панели HipHosting (вкладка
  «Консоль», логин root, пароль показан там же)
- Рабочий пользователь: `deploy`. **Уточнение**: у `deploy` настроен
  **полный passwordless sudo** (`(ALL) NOPASSWD: ALL` в
  `/etc/sudoers.d/deploy`, проверено `sudo -l`) — не только на
  `systemctl`, как было неточно написано здесь раньше. `deploy` также
  состоит в группе `docker` — это не расширяет реальные права (они и
  так эквивалентны root через sudo), просто позволяет не писать `sudo`
  перед каждой `docker`-командой
- Firewall: `ufw`, разрешены только порты 22 (SSH), 80 (HTTP), 443
  (HTTPS)

## Установленное ПО (через apt / официальные репозитории)

- **Docker Engine + Compose plugin** — через официальный apt-репозиторий
  Docker (`download.docker.com`), см. раздел "Docker: образ и контейнер"
  ниже. Само приложение (Node/Express) теперь работает **внутри
  контейнера**, не как процесс на самом VPS
- **Node.js** — LTS, через NodeSource, был установлен для сборки/запуска
  bare-процесса на VPS до перехода на Docker (2026-09-16). Сейчас
  ничего не использует его напрямую (сборка происходит в GitHub
  Actions, приложение — в контейнере), можно оставить для отладки/
  разовых команд или удалить — не мешает
- ~~**PostgreSQL 16** через apt~~ — **удалён 2026-11-07** (`apt purge`).
  Архив его папки данных и настроек: `~/archive/native-postgres-2026-11-07.tar.gz`
  на VPS и копия на Windows-ПК владельца в `E:\MyTracker\server-archive`
  (sha256 `a725ef9d…`). Ночной бэкап от него не зависел — `pg_dump`
  запускается внутри контейнера. История: с 2026-09-17 остановлен и не используется приложением** — сама база
  теперь в Docker-контейнере (см. "База данных" ниже). Оставлен
  установленным, но выключенным, как страховка отката — данные на диске
  не удалялись, будут физически стёрты не раньше начала октября 2026
  (двухнедельный период наблюдения после переключения, см. план в
  истории коммитов)
- **nginx** — через apt, версия 1.24
- **certbot** + `python3-certbot-nginx` — для HTTPS, уже запущен и
  настроен (см. раздел "nginx: reverse proxy + HTTPS" ниже)

## База данных

**С 2026-09-17 PostgreSQL работает в Docker-контейнере** (`tasktracker-db`,
образ `postgres:16-bookworm`) — та же мажорная версия, что была у
нативной установки (обязательно для совместимости дампа при переносе).

- БД: `tasktracker`, пользователь: `tasktracker`
- Данные хранятся в именованном Docker volume `tasktracker-db-data`
  (**не** bind mount) — управляется самим Docker, живёт независимо от
  жизненного цикла контейнера
- Пароль лежит в `/var/www/tasktracker/db.env` на сервере (gitignored,
  отдельно от `server/.env` — меньше площадь у секрета), и всё ещё
  дублируется в `/home/deploy/db_url.txt` (исторически, для справки)
- `db` **не публикует никакого порта на хост** — недоступен ни снаружи
  VPS, ни даже с самого хоста напрямую, только изнутри Docker-сети
  `tasktracker-net` по имени сервиса `db`. Строже, чем было у нативной
  версии (та была ограничена `listen_addresses = localhost`, но
  технически имела открытый порт на loopback)

**⚠️ Самая опасная команда в этой системе**: `docker compose down -v`
или `docker volume rm tasktracker-db-data` — необратимо удаляет все
данные. Обычный `docker compose down` (без `-v`) безопасен, удаляет
только контейнеры и сеть, volume не трогает.

**⚠️ Gotcha с именем volume**: если в `docker-compose.yml` когда-нибудь
уберётся явный `name: tasktracker-db-data` у volume — Docker Compose
молча подставит префикс имени проекта (`tasktracker_tasktracker-db-data`),
и `docker compose up -d db` создаст **новый пустой** volume вместо
реального. Всё будет выглядеть рабочим (healthcheck зелёный, миграции
применятся к пустой схеме без ошибок) — обнаружится только когда
откроешь приложение и увидишь пустоту. Всегда держать `name:` явным.

### Бэкапы

Скрипт `/home/deploy/backup-db.sh` на сервере, запускается ежедневно в
03:00 через `crontab -l` (пользователь `deploy`), теперь снимает дамп
**изнутри контейнера**, не с хоста:

```bash
#!/bin/bash
set -euo pipefail
umask 077

BACKUP_DIR=/home/deploy/backups
mkdir -p "$BACKUP_DIR"

cd /var/www/tasktracker
DB_PASSWORD=$(grep DATABASE_URL server/.env | sed -E 's#.*://[^:]+:([^@]+)@.*#\1#')

TIMESTAMP=$(date +%Y-%m-%d_%H-%M-%S)
docker compose exec -T -e PGPASSWORD="$DB_PASSWORD" db \
  pg_dump -h localhost -U tasktracker tasktracker \
  | gzip > "$BACKUP_DIR/tasktracker_${TIMESTAMP}.sql.gz"

# Храним последние 14 бэкапов, остальные удаляем
ls -1t "$BACKUP_DIR"/tasktracker_*.sql.gz | tail -n +15 | xargs -r rm --
```

`-T` обязателен — у cron нет TTY, а `docker compose exec` по умолчанию
пытается его выделить. Формат бэкапа не изменился (`.sql.gz`, обычный
SQL) — протестировано восстановление свежего бэкапа в отдельный
тестовый контейнер сразу после миграции (2026-09-17), прошло успешно.

Бэкапы лежат в `/home/deploy/backups/`, хранится последние 14 штук.
Каталог доступен только владельцу (`700`), ежедневные архивы и файлы
окружения прода имеют права `600`. `umask 077` применяют до создания
архива, чтобы новые файлы сразу получали закрытые права.
**Ограничение**: бэкапы на том же сервере, что и сама БД — не защищают
от потери VPS целиком, только от случайной порчи данных на живом
сервере. Порядок восстановления, фактические проверки и действия при недоступности личного ПК описаны в [журнале резервных копий](BACKUPS.md). Расписание выше требует сверки с VPS.


## Расположение приложения

Код склонирован в `/var/www/tasktracker` (публичный GitHub-репозиторий,
клонируется без авторизации):

```
git clone https://github.com/Elf1movv/TaskTrackerNew.git /var/www/tasktracker
```

### Файлы окружения (создаются вручную на сервере, не в git)

`/var/www/tasktracker/.env` — **больше не используется в проде**
(остался как безобидный мусор с bare-процесса до 2026-09-16): значение
`VITE_API_URL=/api` теперь запекается прямо в образ на этапе сборки
(`ENV VITE_API_URL=/api` в `Dockerfile`), потому что фронтенд больше не
собирается на самом VPS.

`/var/www/tasktracker/server/.env` — **всё ещё используется**,
контейнер подключает его через `env_file` в `docker-compose.yml`. С
2026-09-18 (добавление авторизации, Better Auth) сюда добавились 4
новые переменные:
```
DATABASE_URL="postgresql://tasktracker:<пароль>@db:5432/tasktracker"
PORT=3001
BETTER_AUTH_SECRET="<случайная строка, см. ниже как сгенерировать>"
BETTER_AUTH_URL="https://mytracker.space"
RESEND_API_KEY="<ключ из аккаунта Resend>"
RESEND_FROM_EMAIL="MyTracker <noreply@mytracker.space>"
```
Хост в `DATABASE_URL` — `db` (имя сервиса в Docker-сети), не `localhost`
и не IP: с 2026-09-17, после перехода на bridge-сеть, `app` достаёт базу
по внутреннему DNS Docker, не через loopback хоста.

**`BETTER_AUTH_SECRET`** — подписывает сессионные куки и токены
(email-подтверждение, сброс пароля). Сгенерировать один раз:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Если этот секрет когда-нибудь потеряется/сменится — все существующие
сессии и незавершённые ссылки подтверждения/сброса пароля станут
недействительными (пользователям придётся войти заново), но данные не
пострадают.

**`RESEND_API_KEY`/`RESEND_FROM_EMAIL`** — без них `server/src/lib/
email.ts` не падает, а просто пишет письмо в лог контейнера вместо
реальной отправки (тот же fallback, что в деве) — то есть без ключа
Resend восстановление пароля и подтверждение почты на проде будут
"молча" не работать для пользователя (письмо реально не улетит), хотя
сервер не покажет ошибки. Проверять после любого передеплоя, если
письма перестали приходить.

**`FEEDBACK_EMAIL_TO`** (2026-09-19, временная бета-фича — виджет
обратной связи, см. `LEARNING.md`) — необязательная, отдельная от
`RESEND_API_KEY`: адрес получателя отзывов ещё не создан, поэтому пока
она пустая, а отзывы просто копятся в таблице `Feedback` и логе
контейнера. Как только появится инбокс для отзывов — прописать сюда,
письма начнут уходить сами, без передеплоя кода.

**`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`** (2026-11-12,
push-напоминания) — пара ключей, которой сервер подписывает уведомления, и
«контакт» отправителя (`https://mytracker.space`). Без них сервер не падает:
push просто выключен (`GET /api/push/key` → 503, в настройках «Уведомления
пока недоступны»), расписание не запускается. Сгенерировать один раз (из
`server/`, где установлен `web-push`):
```bash
node -e 'const k=require("web-push").generateVAPIDKeys();console.log("VAPID_PUBLIC_KEY="+k.publicKey);console.log("VAPID_PRIVATE_KEY="+k.privateKey)'
```
**Ключи не менять без причины:** подписки браузеров привязаны к публичному
ключу — после смены все люди должны заново включить уведомления. Стенд —
своя пара: `STAGING_VAPID_*` в `/var/www/tasktracker-staging/.env.staging`
(пробрасываются в `docker-compose.staging.yml`).

`/var/www/tasktracker/db.env` — новый файл (тоже gitignored), пароль для
самого контейнера `db`:
```
POSTGRES_PASSWORD=<тот же пароль>
```

## Docker: образы и контейнеры

Приложение (фронтенд + бэкенд одним процессом, см.
`docs/ARCHITECTURE.md`) собирается в один Docker-образ по
многоступенчатому `Dockerfile` (в корне репозитория) — сборка происходит
**в GitHub Actions**, не на VPS: frontend-стадия (`npm run build` →
`dist/`), backend-стадия (`prisma generate` + `tsc` → `server/dist/`),
финальная тонкая рантайм-стадия собирает всё вместе.

Образ пушится в **GitHub Container Registry** (`ghcr.io/elf1movv/tasktracker`,
тегами `:latest` и `:<sha>` для поиска), пакет сделан публичным вручную
через настройки GitHub (Packages → tasktracker → Package settings →
Change visibility → Public) — без этого VPS не смог бы `docker compose
pull` без учётных данных для реестра. Postgres берётся готовым из
Docker Hub (`postgres:16-bookworm`), ничего дополнительно собирать
не нужно.

`docker-compose.yml` (в корне репозитория, доезжает до VPS через
обновление до проверенного коммита, лежит в `/var/www/tasktracker/docker-compose.yml`) — с
2026-09-17 два сервиса:
```yaml
services:
  app:
    image: ${PRODUCTION_IMAGE:-mytracker-production:deployed}
    pull_policy: never
    container_name: tasktracker
    restart: unless-stopped
    env_file:
      - server/.env
    ports:
      - "127.0.0.1:3001:3001"
    depends_on:
      db:
        condition: service_healthy
    networks:
      - tasktracker-net

  db:
    image: postgres:16-bookworm
    container_name: tasktracker-db
    restart: unless-stopped
    environment:
      POSTGRES_USER: tasktracker
      POSTGRES_DB: tasktracker
    env_file:
      - db.env
    volumes:
      - tasktracker-db-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U tasktracker -d tasktracker"]
      interval: 5s
      timeout: 5s
      retries: 5
      start_period: 10s
    networks:
      - tasktracker-net

networks:
  tasktracker-net:
    name: tasktracker-net

volumes:
  tasktracker-db-data:
    name: tasktracker-db-data
```

**Сеть — bridge, не host** (сменилось при добавлении `db`): раньше был
`network_mode: host`, потому что Postgres был нативным и контейнеру
нужен был доступ к `127.0.0.1` хоста. Как только Postgres тоже
переехал в контейнер, эта причина исчезла — `app` публикует только
`127.0.0.1:3001` (то же самое, что видел nginx раньше — nginx не
тронут), `db` не публикует вообще ничего, виден только изнутри
Docker-сети. Побочный плюс: `app`-контейнер больше не видит все сетевые
интерфейсы хоста, только свою изолированную сеть.

`depends_on: condition: service_healthy` — `app` не запустится, пока
`db` не пройдёт `pg_isready`-healthcheck; нужен Compose V2 (плагин, не
старый отдельный `docker-compose`) — уже используется, подтверждено
(`docker compose version` → v5.5.1).

`restart: unless-stopped` — сам Docker перезапускает оба контейнера при
падении и после перезагрузки VPS (проверено дважды: `sudo reboot` и до,
и после переноса базы — оба раза поднялись сами, без вмешательства).

**Ротация логов**: у Docker-драйвера `json-file` по умолчанию **нет
ограничения на размер** — лог-файл контейнера рос бы бесконечно. В
`docker-compose.yml` есть общий якорь `x-logging` (`max-size: "10m"`,
`max-file: "3"`), применённый к обоим сервисам — не больше 30MB логов
на контейнер, старые файлы ротируются автоматически.

Управление:
```bash
docker compose -f /var/www/tasktracker/docker-compose.yml ps
docker compose -f /var/www/tasktracker/docker-compose.yml logs -f
docker compose -f /var/www/tasktracker/docker-compose.yml restart
```

**Осознанно НЕ добавлено в автопайплайн**: `docker volume prune` — без
явного указания имени удаляет любой неприсоединённый volume без
подтверждения; если `db` хоть раз не поднимется вовремя во время
автодеплоя, это могло бы снести продовые данные без участия человека.
Чистка диска — только вручную, по конкретному имени volume.

**Известные gotcha (из миграции 2026-09-16 — 2026-09-17)**:
1. При первом переходе на Docker: старый `tasktracker.service`
   (bare-процесс) и новый контейнер несколько минут боролись за порт
   `3001` — контейнер уходил в restart-loop, пока старый systemd-юнит
   не был явно остановлен. При переносе на новый VPS — сначала
   убедиться, что ничего больше не слушает `3001`
2. При переносе базы в контейнер: `name:` у volume — обязателен (см.
   раздел "База данных" выше) — без него легко тихо получить пустую
   базу вместо реальной
3. Если когда-нибудь "временно для отладки" поменяешь
   `127.0.0.1:3001` на `0.0.0.0:3001` — Docker умеет вставлять
   iptables-правила, обходящие ограничения `ufw` именно для портов,
   опубликованных на `0.0.0.0`. Не делать этого без явного понимания
   последствий
4. **`git pull` на VPS может упасть на несвязанном с деплоем конфликте**
   (обнаружено 2026-09-17): в `/var/www/tasktracker/package.json` на
   сервере оставалось незакоммиченное изменение (npm сам дописал
   `allowScripts` при установке пакетов ещё в эпоху до-Docker деплоя,
   когда `npm install` реально выполнялся на самом VPS) — оно тихо
   лежало годами безвредно, пока новый коммит не тронул тот же файл и
   `git pull` не отказался мержить. Автодеплой в CI из-за этого дважды
   подряд падал на шаге `git pull`, **сборка образа при этом проходила
   успешно** — путать с реальной поломкой приложения не стоит, значит
   проблема именно на стороне VPS-репозитория, а не в самом коде.
   Починка: `git checkout -- package.json && git pull` на сервере — с
   переходом на Docker `npm` на самом VPS больше никогда не запускается
   (вся сборка — в CI), так что подобная рассинхронизация отслеживаемых
   файлов больше в принципе не должна возникать

## nginx: reverse proxy + HTTPS

Конфиг `/etc/nginx/sites-available/tasktracker` (симлинк в
`sites-enabled`), `default`-сайт отключён. Итоговая версия после
`certbot --nginx -d mytracker.space -d www.mytracker.space` (certbot сам
дописал блок HTTPS и редирект, вручную это не редактировалось):

```nginx
server {
    server_name mytracker.space www.mytracker.space;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/mytracker.space/fullchain.pem; # managed by Certbot
    ssl_certificate_key /etc/letsencrypt/live/mytracker.space/privkey.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot
}
server {
    if ($host = www.mytracker.space) {
        return 301 https://$host$request_uri;
    } # managed by Certbot

    if ($host = mytracker.space) {
        return 301 https://$host$request_uri;
    } # managed by Certbot

    listen 80;
    server_name mytracker.space www.mytracker.space;
    return 404; # managed by Certbot
}
```

Любой HTTP-запрос редиректит на HTTPS (301). Сертификат обновляется
автоматически — certbot поставил systemd-таймер, вручную ничего делать
не нужно (можно проверить: `sudo systemctl list-timers | grep certbot`).

Проверка конфига перед reload — всегда: `sudo nginx -t`, потом
`sudo systemctl reload nginx`. **Не редактировать блоки `# managed by
Certbot` вручную** — при следующем продлении certbot их перепишет заново.

Рабочий и тестовый виртуальные хосты пишут журнал доступа в
`/var/log/nginx/mytracker-safe-access.log`. В каждом блоке `server`
используется директива `access_log /var/log/nginx/mytracker-safe-access.log mytracker_safe;`.
Формат объявляется в `/etc/nginx/conf.d/mytracker-safe-access.conf`
в контексте `http` вместе с картой групп маршрутов:

```nginx
map $uri $mytracker_request_area {
    default web;
    ~^/api/auth(/|$) auth;
    ~^/api(/|$) api;
}

log_format mytracker_safe '$time_iso8601 $request_method $mytracker_request_area $status $body_bytes_sent $request_time';
```

## Выпуск рабочей версии

Сценарий применён 18.12.2026 при выпуске 9e0a6a9. [Deploy to VPS №50294458507](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/50294458507) завершён успешно. Для владельца порядок прежний — проверить стенд и разрешить конкретный выпуск. Разработчик перед слиянием сверяет состав изменений с одобренной версией. У стенда и рабочей сборки разные параметры Vite.

1. [GitHub Actions](../.github/workflows/deploy.yml) проверяет коммит main, собирает его и получает digest опубликованного образа. Задания выкладки выполняются по одному. Через SSH с закреплённым ключом хоста передаются SHA коммита, digest и [сценарий из этого коммита](../scripts/deploy-production.sh).
2. На VPS требуется существующий клон на ветке main, запущенная БД, доступ к GHCR и Docker Compose V2. Сценарий сверяет вершину main до и после скачивания образа по digest. Локальная ветка обновляется только вперёд до указанного SHA. При расхождении, изменённом Compose или недоступном образе миграция не начинается.
3. Переменная PRODUCTION_IMAGE задаётся на время выпуска. Миграция и запуск app используют один образ. БД не перезапускается. Внешнее резервирование и автоматический откат в этот сценарий не входят. Для изменений схемы заранее проверить совместимость и [порядок восстановления](BACKUPS.md).
4. До 12 попыток с паузой 3 секунды. Сверяются идентификатор образа контейнера, HTTP 200 и ответ {"ok":true} локального и публичного /api/health, а также HTTP 200 и содержимое публичной главной страницы относительно /app/dist/index.html. Запросы выполняются с VPS. Проверка доступности HTTP не проверяет вход и данные. После успеха образ получает локальную метку mytracker-production:deployed.

### Перезапуск и сбой

Для обычного перезапуска существующего приложения использовать docker compose restart app. При пересоздании без PRODUCTION_IMAGE Compose берёт только локальную метку последнего успешного выпуска. На новом сервере до первого успешного выпуска такой метки нет. При восстановлении сначала поднять только db, скачать согласованный образ по точному digest и передать его полное имя через PRODUCTION_IMAGE. Не использовать latest для выбора версии.

При ошибке после миграции задание завершится с ошибкой, но новый контейнер может уже работать. Метка предыдущего успешного выпуска не означает, что он совместим с текущей БД. До повторного запуска проверить фактический образ, состояние миграций, доступность сайта и причину сбоя. Не переключать версию автоматически. После разрешения повторить выкладку только актуального коммита. Старые образы автоматически не удаляются, контролировать свободное место.

Локальная проверка из корня репозитория выполняется командой bash scripts/qa/deploy-production.test.sh. Она имитирует Git, Docker и сеть без выкладки.

Сценарий Actions использует три GitHub Secret (Settings → Secrets and variables → Actions →
New repository secret) — добавлены владельцем репозитория вручную,
не через CI, новых секретов для перехода на Docker не понадобилось:
- `VPS_HOST` = `185.65.202.121`
- `VPS_USER` = `deploy`
- `VPS_SSH_KEY` = приватный ключ deploy-пары (не личный `id_ed25519`
  пользователя) — сгенерирован специально для CI, публичная половина уже
  на сервере

Если этот ключ когда-нибудь утечёт — просто удалить его строку из
`/home/deploy/.ssh/authorized_keys` на сервере и сгенерировать новую
пару, не трогая личный доступ владельца по SSH.

## Статус

- Гранулярный API (см. `docs/ARCHITECTURE.md`) — задеплоен и проверен в
  проде 2026-09-16
- Переход на Docker-деплой (приложение) — сделан и проверен в проде
  2026-09-16: образ собирается в GitHub Actions, пушится в GHCR (пакет
  публичный), VPS только `pull` + `up -d`; старый `tasktracker.service`
  удалён; переживание перезагрузки VPS проверено; автодеплой через пуш
  в `main` проверен end-to-end
- Контейнеризация PostgreSQL — сделана и проверена в проде 2026-09-17:
  реальные продовые данные перенесены (репетиция на копии → реальное
  переключение с построчной сверкой количества записей на каждом шаге
  → пост-деплой верификация), сеть переведена на bridge, backup-скрипт
  переписан под контейнер и протестирован (создание + восстановление в
  отдельный контейнер), переживание перезагрузки VPS проверено с обоими
  контейнерами. Нативный PostgreSQL удалён 2026-11-07 (архив — см.
  "Установленное ПО")

## Telegram · до подключения, 18.12.2026

Отправщик резервной копии — отдельная операция на VPS. Выкладка приложения не создаёт бота, не устанавливает ключи и не включает расписание. До изменения cron пройти [репетицию восстановления](BACKUPS.md) и подтвердить передачу рабочих данных. Отключение отправки не должно прерывать локальное резервирование.

Для будущих уведомлений Control различать production и staging, подтверждать успех по итоговому статусу выкладки и проверке сайта. Недоступность Telegram не должна менять итог релиза или запускать повторную миграцию. Исключить передачу содержимого секретов и полных журналов. Порядок действий при сбое основного VPS согласовать до включения тревог.

## Хранение образов на VPS · 23.12.2026

Для deploy установлена отдельная задача cron на 17-й минуте каждого часа с блокировкой flock. Скрипт /home/deploy/mytracker-image-retention-v1/retention.cjs проверяет работающий tasktracker и метку mytracker-production:deployed, предыдущий замеченный образ и ближайшую более старую сборку. Проверяет ссылки всех контейнеров, включая остановленные. Отбирает только собственные образы проекта старше суток, созданные до работающей версии. Не использует принудительное удаление и общую очистку Docker. Старые rollback-метки обрабатываются только в окне 2–5 декабря 2026 года. Стенд сохраняет свою политику. Образы с конфликтами ссылок могут остаться.

В закрытом каталоге state.json хранит идентификаторы для отката, status.log — итог последнего запуска. При отключении по согласованию убрать только строку с retention.cjs. Исходная установка b09a71f, обновления 92b082a и d17ad75 в control-image-retention. Текущий шаблон обновляет существующий каталог с проверкой предыдущей версии ветки, не предназначен для повторной установки.
