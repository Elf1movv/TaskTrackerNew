# Изолированный тестовый сайт

Рабочая ветка — `develop`. Все обычные итерации идут в неё. Ветка `main`
предназначена для согласованных релизов. Для выпуска после проверки стенда
открываем pull request из `develop` в `main`. Перед слиянием требуется
явное разрешение владельца. После выпуска синхронизируем `develop` с `main`.
Прямой push в `main` тоже запускает production. Ограничение прямых push
нужно настроить отдельно в правилах репозитория.

При push в `develop` GitHub Actions запускает проверки клиента и сервера
с временной PostgreSQL. После успеха собирает образ `staging-<sha>` и
запускает `bash scripts/staging-deploy.sh "$GITHUB_SHA"`.
Сценарий создаёт [уникальную копию](BACKUPS.md), проверяет полное чтение архива и вершину ветки,
выполняет миграции и проверяет образ и HTTP 200 на /api/health. При ошибке
проверь журнал запуска. Автоматического отката нет. Повторный запуск
через workflow_dispatch разрешён только с develop.

## Доступ к стенду

Для окружения staging разрешаем только ветку develop. На текущем этапе оба процесса
используют общие секреты репозитория VPS_HOST, VPS_USER и VPS_SSH_KEY.
Ключ находится на временном исполнителе только во время выкладки. Стенд
проверяет закреплённый публичный ключ Ed25519. При его смене остановись
и сверь новый отпечаток через доверенный канал. Общий пользователь имеет
административный доступ к VPS. Разделение веток не ограничивает его права.

Стенд использует отдельные аккаунты, секреты, сеть и PostgreSQL-том.
Данные production не копируются. Дальше приведены исторические записи.

## Текущее состояние

30.12.2026. [ab7c452](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52725504276) выпущен напрямую в main по решению владельца. Обновлены привычки, вход Google, Google Календарь и финал знакомства. Проверки CI, сборка и выкладка с миграцией CalendarVault прошли. На mytracker.space /api/health, /, /today, /habits, /calendar и /login вернули 200, страницы используют index-DPptR-7p.js. Вход Google включён, календарь без сессии вернул 401. Авторизация с аккаунтом и чтение событий не проверялись. Полный повтор браузерных сценариев отложен до переработки онбординга. Стенд остался на 6aca22d.

30.12.2026. [6aca22d](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52700506737) на тесте. Проверки клиента и сервера, сборка и выкладка прошли. Тайм-аут SleepPage в CI не повторился. /api/health, /habits и index-BC-_7RYa.js вернули 200, найден habits.hideGraph. API сообщает google=true. Приёмка после входа и офлайн-перезапуск на устройствах открыты. Production не изменяли.

29.12.2026. [1ebd86e](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52609425641) на тесте. Deploy staging завершился успешно. /api/health и /habits вернули 200. В index-CoPC7v1l.js найден habits.hideGraph. Визуальная приёмка после входа открыта. Production не затрагивали.

29.12.2026. [bb3d93f](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52563168332) на тесте. CI, сборка и выкладка успешны. /api/health и /login вернули 200, index-DO8lnVZU.js. API сообщает google=true. Старт входа ведёт на accounts.google.com с ожидаемыми клиентом и callback, state присутствует, права email, profile и openid. Календарь без сессии вернул 401.

29.12.2026. [14f14fd](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52561065521) на тесте, включая Матрицу и код интеграции Google. CI, сборка и выкладка успешны. /api/health и /login вернули 200, index-DO8lnVZU.js. Без сессии /api/google-calendar вернул 401. /api/auth/providers вернул 200 и google=false. Проверить STAGING_GOOGLE_ENV в окружении staging, повторить выкладку и проверить OAuth. Production без изменений.

28.12.2026. [8ba093d](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52347664590) на тесте. Проверки, сборка и выкладка завершились успешно. /api/health, /today и /tasks вернули 200. В index-C-llrHku.js проверен data-today-nav. В index-BVZFm3Tv.js найдены data-week-cell, data-habit-block, Move habit, Destination group и focus-task. Визуальная проверка после входа открыта.

28.12.2026. [c33f7f9](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52340347556) на тесте. Проверки, сборка и выкладка успешны. /api/health, /today и /tasks вернули 200. В index-CxpSlus4.js проверено Move right, в index-DqfXPl7N.js проверены Daily focus и Timeline. Визуальная приёмка с входом открыта.

28.12.2026. [b425f57](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52284603436) на тесте. Проверки, сборка и выкладка успешны. /api/health, /tasks, /goals вернули 200, index-D5S96fKv.js подключает index-DINwSLll.js с /goals/link и Select more tasks. Проверка с входом открыта.

28.12.2026. [5aaa56f](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52277557072) выложен на тест. /api/health, /tasks, /goals вернули 200. В view-toggle-Cz7Pk5Nr.js проверены data-linked-target и scrollIntoView, в view-toggle-Dz2kP1ez.css подсветка и внутренний отступ. Ручная проверка с входом открыта. Основной сайт без изменений.

### Оформление макета 30

28.12.2026. [6f6806b](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52274895467) успешно выложен на тест. /api/health, /tasks и /goals ответили 200. В index-BJrlOjGj.js и index-Dbq0oDim.js подтверждена разметка макета 30. В view-toggle-CYF1PUVd.css проверены заголовки, категории слева от 768 px и последний край ленты. Визуальная приёмка с входом открыта. Основной сайт не менялся.

### Версия с общей логикой

28.12.2026. [8c0b22f](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52246420211) выложен на тест. /api/health, /tasks, /goals и /sleep ответили 200. В index-Bq3TcEwO.js найден переключатель дат, в index-Dius5qbg.js — доска и /detach. Вход и ручная проверка на телефоне не проводились. Основной сайт без изменений.

### Предыдущая выкладка

28.12.2026. [8b905a9](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52232565780) успешно выложен на [стенд](https://test.mytracker.space/tasks?preview=30#goals-board). После краткого 502 проверены HTTP 200 для /api/health, /tasks?preview=30, /goals, BoardPreview-DHS-K75Q.js и BoardPreview-UTTNjKos.css. В JS и CSS совпадает board-preview, есть конечное выравнивание ленты. Проверка на телефоне открыта. Основной сайт не обновлялся.

28.12.2026. [008eb39](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52230848627) выложен на стенд. Проверки, сборка и деплой успешны. HTTP 200 на /api/health, /tasks?preview=30, /goals и оба ресурса BoardPreview. При проверке выявлено несовпадение gallery28 в разметке и board-preview в CSS. Исправлено в 8b905a9.

27.12.2026. Матрица с виджетом, Помодоро и мобильные окна выпущены. [Стенд 816c51e](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52131604904) и [прод 8a2897a](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52132435034) успешно прошли проверки и выкладку. На обоих сайтах /api/health, /sleep, /today и /matrix вернули 200, совпадает index-Ch9RE-So.css с правилами видимой области и вложенных окон. Проверены маркеры фонов и смещений в JS. На телефоне поведение ещё не проверено. Сервер и схема не менялись.

27.12.2026. Стенд eaad229, [Deploy staging 52109843844](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52109843844) успешен. /today, /matrix, /api/health вернули HTTP 200. Новая фаза подтверждена в index-zJHqS1Ii.js и index-eqDVfYd1.css. Визуальная проверка на устройствах открыта. Продакшен acbde1f без изменений.

27.12.2026. Стенд 2c1d708, [Deploy staging 52108376953](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52108376953) успешен. /today, /matrix и /api/health ответили HTTP 200. В index-B7JRGAlW.js подтверждены четыре фона Помодоро, в index-ZYpdHxF7.css — стили анимации и паузы. Плавность на устройствах не проверена. Продакшен acbde1f без изменений.

27.12.2026. Стенд b0974a2, [Deploy staging 52100017903](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52100017903) успешен. /today, /matrix и /api/health вернули HTTP 200. В загруженном index-bUUPfVCQ.css подтверждены три колонки нижней сетки. Визуальная проверка на ПК открыта. Продакшен acbde1f без изменений.


27.12.2026. Стенд e97b90b, [Deploy staging 52098307211](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52098307211) завершён успешно. /today, /matrix и /api/health вернули HTTP 200. Основной модуль index-KBI9If17.js, получены index-CZXiNgb2.js и index-B7e5yTZY.js с передачей и чтением matrixZone. Визуальная приёмка на ПК и телефоне открыта. Продакшен acbde1f без изменений.


27.12.2026. Стенд 012e0e8, [Deploy staging 52068016112](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52068016112) успешно завершён. /matrix и /api/health ответили HTTP 200. Из index-D_-geQyA.js загружены модуль Матрицы index-CPVBCG7J.js и стили index-DUUZFts0.css. Проверены признаки фокуса, переноса и анимации. Приёмка на ПК и телефоне открыта. Продакшен acbde1f без изменений.


27.12.2026. Production acbde1f, [Deploy to VPS 52011478582](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52011478582) завершился успешно. Выпущены сон, настроение и их виджеты на «Сегодня» без скриптов Control и миграций. Стенд остаётся на c1439c3. На mytracker.space /sleep, /mood, /today и /api/health вернули HTTP 200. В index-w8sfZ9hU.js подтверждены оба маршрута, загружены moodWash-DJsDaijw.js и moodWash-1bHbaQHM.css. Браузерный прогон и ручная проверка на устройствах открыты.


26.12.2026. На тесте c1439c3. [Actions 52006941512](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52006941512) завершился успешно. /today, /mood и /api/health вернули HTTP 200. Основной модуль index-CboMMHiJ.js, новые градиенты в moodWash-1bHbaQHM.css и moodWash-ClqsaEjb.js. Ручная приёмка на устройствах открыта. Продакшен без изменений.

### Предыдущие проверки

26.12.2026. На [«Сегодня»](https://test.mytracker.space/today) и [«Настроении»](https://test.mytracker.space/mood) версия 5cc5de4. [Actions 52004653223](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/52004653223) успешно завершил проверки, сборку и деплой. Обе страницы и /api/health вернули HTTP 200. Основной модуль index-fjkemDE4.js, компактная сетка index-C8604omz.css, градиент moodWash-Ci2MYTTn.js и moodWash-B0I7HgbJ.css. Осмотр в обеих темах и проверка перетаскивания мышью открыты. В main не отправляли.

26.12.2026. На тесте 6f0355d — [Сегодня](https://test.mytracker.space/today) и [Настроение](https://test.mytracker.space/mood) с Мипом. [GitHub Actions 51981949292](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51981949292) завершён успешно для 6f0355d392b7f30dc19c01e874513ab8cf7426a3. Страницы и /api/health вернули HTTP 200. Обе страницы используют index-C8E_y-CZ.js. Проверены признаки виджета в index-B_-A4c8l.js, Мипа в moodWash-Cb6jBuUE.js и статистики в index-8oMiyMqf.js. Ручная приёмка с авторизацией на устройствах открыта. В main не отправляли.

26.12.2026. На [стенде](https://test.mytracker.space/sleep) версия 0fe6f01. [GitHub Actions 51963235379](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51963235379) подтвердил проверки, сборку и деплой. /sleep и /api/health вернули 200. Главный модуль сменился на index-roZBM_tc.js, в index-OPxX_1GO.js проверены эффект нажатия и подпись солнца. Ручная приёмка на ПК и телефоне открыта. Main не изменялась.

23.12.2026. [Очистка MyTracker](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51313684998) завершена. За два прохода удалено 17 устаревших образов, доступно 8454 МиБ вместо 153 МиБ. Сохранены рабочие версии и откаты, оба API вернули HTTP 200. Автоматическая проверка каждый час в :17. Приложение не перевыкладывалось.

23.12.2026. [Панель Control установлена](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51278506377) на VPS, cc313f8. Подтверждены ежеминутная задача, отправка клавиатуры и первый опрос Telegram. Расписание ZIP сохранено. Приложение не перевыкладывалось.

23.12.2026. [Control установлен на VPS](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51268258974), 7669e4b. Проверены расписание на 06:15 МСК ежедневно и доставка первого реального ZIP со сводкой в привязанный личный чат. Приложение и стенд не перевыкладывались.

- 2026-12-22. [Отдельная установка age 1.4.0 на VPS](BACKUPS.md#результат-установки-22122026) выполнена без выкладки приложения. Production f45c737, стенд dbf10ae. Доставка в Telegram не включена.

- 2026-12-22. По поручению владельца main обновлена с 3cbd681 до f45c737 для быстрой смены категории задачи. Стенд остался на dbf10ae. [Production №51092122386](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51092122386) успешно завершил проверки, сборку и выкладку. На mytracker.space, /tasks и /today сборка index-DLys5oDY.js заменила index-BkGN1sbJ.js. Проверены health, /sw.js, манифест MyTracker и 58 адресов /assets/. В index-BXv-C1lB.js найдены действие смены категории для ПК и пункт меню телефона. Заголовок напоминаний сохранён. Локальная develop включает релиз. В аккаунт не входили, ручной перенос на устройствах не проверялся. Control в релиз не входил.

- 2026-12-22. По прямому поручению владельца выпущено только исправление напоминаний на мобильной главной с тестами и спецификацией. main перешла с dbf10ae на 3cbd681, стенд остался на dbf10ae. [Production №51046858150](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51046858150) завершил проверки, сборку и выкладку. На mytracker.space главная и /today получили index-BkGN1sbJ.js вместо index-LhrU8gnW.js. Проверены /api/health (ok=true), /sw.js, манифест MyTracker и 58 адресов /assets/. В index-Ci5D4If2.js найден двойной заголовок. Пользовательские записи и устройство владельца не проверялись. В локальную develop включён релиз без изменения содержимого файлов.

- 2026-12-22. Выпущен dbf10ae. Относительно 822445a поведение изменено только в Помодоро. [Стенд №51032517280](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51032517280) успешно развернул index-DSphvjyf.js, проверены 68 ресурсов. По разрешению владельца main обновлена с 7ee4425 до точного SHA стенда через fast-forward. [Production №51033916971](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/51033916971) успешно выполнил проверки, сборку, миграцию OfflineReceipt и проверку запущенного образа. На mytracker.space index-BMjatXmj.js сменился на index-LhrU8gnW.js. Проверены 67 ресурсов рабочей PWA и манифест MyTracker. На обоих сайтах главная, /today, /tasks, /calendar, /sleep, /mood, /matrix, /sw.js и /api/health вернули 200, ok=true. Без сессии /api/sync и /api/sync/events вернули 401. Обе мелодии присутствуют в JS. Журналы VPS, актуальность резервной копии и звук на устройствах независимо не проверены.

- 2026-12-22. На test.mytracker.space опубликован 822445a. [Deploy staging №50989304307](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/50989304307) завершился успешно. /today отдаёт index-O3moFSDB.js с общей кнопкой заметок и напоминаний. Проверены 68 ресурсов PWA, /sw.js и /api/health (200, ok=true). Без сессии /api/sync и /api/sync/events вернули 401. main осталась на 7ee4425. Проверить внешний вид на телефоне.

- 2026-12-22. На test.mytracker.space опубликован f5217ed. [Deploy staging №50987757105](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/50987757105) завершился успешно. /today отдаёт index-COW5iwWK.js. В JS найдены bg-clip-content и p-1.5, в CSS — background-clip:content-box. Проверены 68 ресурсов PWA, /sw.js и /api/health (200, ok=true). Без сессии /api/sync и /api/sync/events вернули 401. Визуальная проверка на телефоне открыта. main осталась на 7ee4425.

- 2026-12-22. На test.mytracker.space опубликован 861ad9d с мобильными исправлениями. [Deploy staging №50985368143](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/50985368143) успешно завершил проверки, сборку и развёртывание. HTTP 200 и index-BT8x--h7.js на /, /index.html, /today, /tasks, /calendar, /sleep, /mood и /matrix. Проверены 68 ресурсов PWA, включая 58 файлов app-assets, тестовый манифест и иконки. /sw.js и /api/health вернули 200, ok=true. Без сессии /api/sync и /api/sync/events вернули 401. В клиенте найдены offline.checking, offline.details, offline.reminder, offline.needNetwork и data-sheet-side. Отдельно логи VPS и записи БД не проверялись. [Мобильная приёмка](ITERATION_PLAN.md) открыта. Git подтвердил main на 7ee4425.

- 2026-12-22. На test.mytracker.space опубликован e8d42c1, этапы 5г–5е. [Deploy staging №50978961987](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/50978961987) успешно завершил проверки, сборку и выкладку. HTTP 200 для /, /index.html, /today, /tasks, /calendar, /sw.js, 58 файлов app-assets, тестового манифеста, иконок и файлов автономного экрана. Сборка index-BCcpsArU.js содержит deleteQueued, moveQueued, resolveOrder, savePlan и offline.planSchedule. /api/health вернул 200 и ok=true. Без сессии /api/sync и /api/sync/events вернули 401. Логи VPS и записи БД отдельно не проверялись. Обновление установленной PWA и [приёмка на устройствах](ITERATION_PLAN.md) открыты. Ветка main осталась на 7ee4425.

> Этот раздел **перезаписывается** при каждой выкладке (правило экономии,
> 2026-11-08). Разделы «Состояние на …» ниже — история до этого правила,
> их больше не дописываем; история дальше — в git.

- 2026-12-21. На test.mytracker.space опубликован 46de446 с 5в. [Deploy staging №50871088572](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/50871088572) успешно выполнил проверку, сборку и выкладку. HTTP 200 для /, /tasks, /today, /api/health, /sw.js, /manifest.webmanifest и index-C30-CIPr.js. В клиенте найдены editQueued, resolveEdit, offline.choose и offline.copy. Без сессии /api/sync и /api/sync/events вернули 401. Счётчики записей и ошибки логов отдельно не сверены. Приёмка на устройствах открыта. Git подтвердил main на 7ee4425.

## Состояние на 2026-11-08 — выпускная уборка

- Стенд: коммит `918dc56`, образ `staging-918dc56…`. Применена миграция
  `20261108180000_release_cleanup` (журнал старых задач, удаление панели
  разбора и мёртвых колонок); health 200, ошибок в логах нет.
- На стенде не было ни неразобранных (`legacyPending`), ни убранных панелью
  (`retiredAt`) задач, поэтому журнал не пополнился и ничего не удалено.
- Перед установкой: `backups/20261108-release-cleanup-918dc56.dump`.
  Количество пользователей/заметок/задач/целей/планов/напоминаний/записей
  журнала до и после: 3/10/2/2/5/2/1.
- Прод не менялся: бандл `index-sgl6wU7h.js`.
- Откат: остановить app, восстановить этот дамп (`pg_restore --clean`) —
  миграция удалила колонки, поэтому одной смены образа мало; затем
  `STAGING_IMAGE=…staging-bb64d34…` и checkout `be80df0`.

## Состояние на 2026-11-08 — общий порядок этапов и подцелей

- Стенд: коммит `bb64d34` (этапы цели и подцели переставляются между
  собой, поле `order` в JSON), образ `staging-bb64d34…`. Миграций нет;
  health 200, ошибок в логах нет.
- Перед установкой: `backups/20261108-goalorder-bb64d34.dump`. Количество
  пользователей/заметок/задач/целей/привычек до и после: 3/10/2/2/0.
- Прод не менялся: бандл `index-sgl6wU7h.js`.
- Откат: вернуть `STAGING_IMAGE=…staging-3f8cbcb…` и checkout `3f8cbcb`.
  Записанные `order` старой версии не мешают (она их просто не читает).

## Состояние на 2026-11-08 — дерево целей без заголовков

- Стенд: коммит `3f8cbcb` (цель — один список: этапы, затем подцели, без
  заголовков разделов), образ `staging-3f8cbcb…`. Миграций нет; health 200,
  ошибок в логах нет.
- Перед установкой: `backups/20261108-goaltree-3f8cbcb.dump`. Количество
  пользователей/заметок/задач/целей/привычек до и после: 3/10/2/2/0.
- Прод не менялся: бандл `index-sgl6wU7h.js`.
- Откат: вернуть `STAGING_IMAGE=…staging-33efd26…` и checkout `33efd26`.

## Состояние на 2026-11-08 — заметки по 5

- Стенд: коммит `33efd26` (заметки на главной по 5 вместо 10), образ
  `staging-33efd26…`. Миграций нет; health 200, ошибок в логах нет.
- Перед установкой: `backups/20261108-notes5-33efd26.dump`. Количество
  пользователей/заметок/задач/целей/привычек до и после: 3/10/2/2/0.
- Прод не менялся: бандл `index-sgl6wU7h.js`.
- Откат: вернуть `STAGING_IMAGE=…staging-05d1aa0…` и checkout `d4471a4`
  (данные не затронуты, дамп не нужен).

## Состояние на 2026-11-08 — итерация 3.1

- Стенд: коммит `05d1aa0`, образ `staging-05d1aa0…`. Миграция
  `20261108150000_goal_subgoals` применена; health 200, ошибок в логах нет.
- Перед установкой: `backups/20261108-iteration31-05d1aa0.dump` (читается
  `pg_restore -l`, 15 таблиц с данными), `.env`, `.before.txt`. Количество
  пользователей/заметок/задач/целей/планов/напоминаний/привычек до и после
  совпало (3/8/2/2/5/2/0).
- Прод не менялся: `tasktracker` на `:latest`, бандл `index-sgl6wU7h.js`,
  код на сервере `eaf417d`.
- Откат к третьей итерации: остановить app, восстановить
  `backups/20261108-iteration31-05d1aa0.dump` (снят прямо перед 3.1),
  вернуть `STAGING_IMAGE=…staging-446eb7b…` и checkout `8e79e73`.

## Состояние на 2026-11-08 — третья итерация

- Стенд: коммит `446eb7b`, образ `staging-446eb7b…`, запущен 2026-11-07
  23:08 UTC. Миграция `20261108120000_simplify_notes_goal_category`
  применена через `deploy-staging-schema.mjs`; health 200, ошибок в логах нет.
- Перед установкой: `backups/20261108-iteration3-446eb7b.dump` (pg_dump -Fc,
  читается `pg_restore -l`), `.env` — копия `.env.staging`, `.before.txt` —
  количество записей. После установки количество пользователей, заметок,
  задач, целей, планов и напоминаний совпало (3/7/2/2/2/2). Одна тестовая
  заметка имела дату появления — дата удалена вместе с колонкой, сама
  заметка осталась в «Актуальных».
- Прод не менялся: `tasktracker` на `:latest`, бандл `index-sgl6wU7h.js`
  до и после.
- Аккаунт владельца для проверки: `nikita-test2@example.com` (подтверждён
  2026-11-12; пароль от прежнего `nikita-test@example.com` утерян). Прежний: `nikita-test@example.com` (подтверждён
  2026-11-08 скриптом `verify-staging-user.mjs`).
- Откат к второй итерации: остановить app, восстановить дамп
  (`pg_restore --clean`), вернуть `STAGING_IMAGE` и checkout `586b931`.

## Состояние на 2026-11-07 (проверено по SSH, только чтение)

- **Вторая итерация уже установлена на стенд.** Контейнер
  `mytracker-staging-app-1` — образ `staging-586b931…` (последний коммит
  ветки от 2026-11-02), запущен 2026-11-02 14:48 UTC, работает без ошибок
  в логах; health 200. Запись об этом в документы тогда не попала — факт
  восстановлен по серверу.
- Перед установкой сделана резервная копия базы стенда и снимки
  содержимого «до/после»: `/var/www/tasktracker-staging/backups/20261102-independent-586b931.*`
  (`.dump`, `.before.json`, `.after.json`, `.contents`, `.env`).
- По логам 2026-11-06 вечером стенд открывали в Chrome на Mac (~170
  запросов). Были ли это проверка владельцем или браузерные сценарии —
  неизвестно; итог публичной проверки нигде не записан.
- Прод не менялся: контейнер `tasktracker` на `:latest`, ежедневные
  копии прод-базы в `~/backups` идут (последняя 2026-11-07 03:00).

## Состояние на 2026-10-06

- Ветка опубликована; приложение стенда — коммит `a69c0c1`, образ
  `ghcr.io/elf1movv/tasktracker:staging-a69c0c16f7a92aa7473b6609dadf2c5d4926fe17`.
- [Сборка GitHub Actions](https://github.com/Elf1movv/TaskTrackerNew/actions/runs/37337042921)
  завершилась успешно. Main остаётся `eaf417d`.
- `/var/www/tasktracker-staging`: отдельный checkout, `.env.staging` с
  правами 600, собственные секреты. Compose-проект `mytracker-staging`,
  БД `tasktracker_stage`, том `mytracker-staging_staging-db`.
- Все 20 миграций применены, повторный запуск не меняет схему.
  App слушает только `127.0.0.1:3002`, health возвращает `{"ok":true}`.
- Nginx: отдельный файл `/etc/nginx/sites-available/tasktracker-staging`
  и ссылка в sites-enabled, server_name `test.mytracker.space`.
  Конфигурация проверена; запрос с этим Host маршрутизируется на стенд.
- Проверены на развёрнутом образе: регистрация/подтверждение/вход,
  отдельные Secure/HttpOnly cookies, Note, Task→Goal, Plan→Task,
  точная длительность, On hold, относительные сигналы, удаление цели
  с сохранением задач/планов и явная очистка будущих интервалов.
  Временный QA-аккаунт и его данные удалены после проверки.
- Рабочий сайт и его `/api/health` отвечают; production не обновлялся.
- DNS-запись `test.mytracker.space` → `185.65.202.121` добавлена владельцем.
  HTTPS-сертификат выпущен 2026-10-05, срок до 2027-01-03, автоматическое
  продление настроено Certbot. HTTP перенаправляется на HTTPS.
- Тестовый вход и регистрация явно подписаны как отдельный сайт.
  После регистрации показывается инструкция ручной активации вместо
  обещания письма: доставка почты на стенде отключена.
- В настоящем Chrome через публичный HTTPS проверены регистрация с
  инструкцией активации, вход, метка стенда, создание заметки и сохранение
  после перезагрузки. Заметка не создаёт Task/Plan. При ширине 390 px
  блок заметок не вызывает горизонтального переполнения; ошибок JS нет.
  Cookie сессии Secure/HttpOnly принадлежит только test.mytracker.space
  и не отправляется на mytracker.space. Временный браузерный QA-аккаунт
  удалён после проверки.
- Стенд готов к проверке владельцем: https://test.mytracker.space.
  Запрошенный аккаунт владельца активирован. Новые аккаунты активируются
  после регистрации и сообщения email.
- 2026-10-06: расширенный публичный прогон — 32 функциональных сценария;
  результаты и открытое замечание по кратковременной нестабильности
  HTTPS/SSH записаны в [PRODUCT_LOGIC_TESTING.md](./PRODUCT_LOGIC_TESTING.md).
  Последующий health — 200 за 0,24 с; причина эпизода ещё не установлена.

## Подготовка

1. DNS: A-запись `test.mytracker.space` → `185.65.202.121`.
2. Отдельная директория `/var/www/tasktracker-staging`; не использовать
   `/var/www/tasktracker` и его env/Compose для тестовых команд.
3. Скопировать `.env.staging.example` в `.env.staging`, создать независимые
   случайные секреты, права файла 600. Не добавлять файл в Git.
4. Workflow `staging.yml` собирает только `staging-<SHA>`; production
   `latest` не затрагивается. Указать этот неизменяемый тег в env.
5. Проверить конфигурацию командой ниже, затем запустить БД, миграцию и app.

```sh
docker compose --env-file .env.staging -p mytracker-staging -f docker-compose.staging.yml config --quiet
docker compose --env-file .env.staging -p mytracker-staging -f docker-compose.staging.yml pull
docker compose --env-file .env.staging -p mytracker-staging -f docker-compose.staging.yml up -d db
docker compose --env-file .env.staging -p mytracker-staging -f docker-compose.staging.yml run --rm -T app node scripts/deploy-staging-schema.mjs < /dev/null
docker compose --env-file .env.staging -p mytracker-staging -f docker-compose.staging.yml up -d app
```

На чистой БД историческая миграция категорий требует устранения четырёх
стартовых записей без владельца. `deploy-staging-schema.mjs` проверяет
пустоту пользовательских таблиц и точный состав этих записей, исправляет
только их и продолжает миграции. На production скрипт запускать запрещено;
он сам проверяет отдельное имя БД/префикс. Применённые миграции не меняются.

6. Отдельный nginx server_name с proxy_pass http://127.0.0.1:3002,
   отдельный HTTPS-сертификат. Проверить `nginx -t` перед reload.
7. Проверить health, вход, CRUD, переносы, связи и отсутствие production
   cookies. Префикс cookies: `mytracker-staging`, домен отдельный.

## Тестовые аккаунты

Пользователь регистрируется с отдельным тестовым паролем. Реальных писем
нет; подтверждается только запрошенный тестовый аккаунт:

```sh
docker compose --env-file .env.staging -p mytracker-staging -f docker-compose.staging.yml exec app node scripts/verify-staging-user.mjs tester@example.com
```

Скрипт откажется работать без префикса staging и имени тестовой БД.

## Возврат

До выпуска в main достаточно прекратить использование стенда — рабочий
сайт всё время остаётся прежним. Тестовый том не удалять: его данные могут
понадобиться для сравнения/доработки.

Выпуск в main требует отдельного подтверждения после пользовательского
тестирования. До него обязательны свежий production-бэкап, пробное
восстановление, сохранённый предыдущий образ и проверенный экспорт новых
сущностей. Старый код не показывает Note/CalendarPlan; один task не может
представить несколько новых интервалов. Поэтому возврат образа сам по себе
не является полноценным возвратом логики с сохранением видимости новых
данных. Не восстанавливать старый бэкап поверх новых записей молча.
