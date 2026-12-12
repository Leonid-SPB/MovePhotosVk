import type { AppLanguage } from './detect';

export interface HelpFeatureItem {
  title: string;
  description: string;
}

export interface HelpHowToItem {
  id: string;
  title: string;
  intro?: string;
  steps: string[];
  tip?: string;
}

export interface HelpFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface OpenSourceCredit {
  name: string;
  copyright: string;
  license: 'MIT' | 'ISC' | 'Apache-2.0';
}

export interface HelpGuideContent {
  overviewHeading: string;
  overviewIntro: string;
  featuresHeading: string;
  features: HelpFeatureItem[];
  howToHeading: string;
  howTos: HelpHowToItem[];
  faqHeading: string;
  faqs: HelpFaqItem[];
  supportHeading: string;
  supportIntro: string;
  supportAuthorLabel: string;
  acknowledgementsHeading: string;
  acknowledgementsIntro: string;
  appLicenseNotice: string;
  licensesAccordionTitle: string;
  mitNoticeTitle: string;
  iscNoticeTitle: string;
  apacheNoticeTitle: string;
}

export const OPEN_SOURCE_CREDITS: readonly OpenSourceCredit[] = [
  {
    name: 'React, React DOM, Scheduler',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    license: 'MIT',
  },
  {
    name: 'VKUI, VK Icons, VK Bridge (@vkontakte/vkui, @vkontakte/icons, @vkontakte/vk-bridge, @vkontakte/vkjs)',
    copyright: 'Copyright (c) 2017-present VK LLC / V Kontakte, LLC.',
    license: 'MIT',
  },
  {
    name: 'Yet Another React Lightbox',
    copyright: 'Copyright (c) 2022 Igor Danchenko.',
    license: 'MIT',
  },
  {
    name: 'fflate',
    copyright: 'Copyright (c) 2026 Arjun Barrett.',
    license: 'MIT',
  },
  {
    name: 'Zustand',
    copyright: 'Copyright (c) 2019 Paul Henschel.',
    license: 'MIT',
  },
  {
    name: 'Zod',
    copyright: 'Copyright (c) 2025 Colin McDonnell.',
    license: 'MIT',
  },
  {
    name: 'idb',
    copyright: 'Copyright (c) 2016 Jake Archibald.',
    license: 'ISC',
  },
  {
    name: 'Floating UI (@floating-ui/core, dom, react-dom, utils)',
    copyright: 'Copyright (c) 2021-present Floating UI contributors.',
    license: 'MIT',
  },
  {
    name: 'clsx',
    copyright: 'Copyright (c) Luke Edwards.',
    license: 'MIT',
  },
  {
    name: '@swc/helpers',
    copyright: 'Copyright (c) SWC Project contributors.',
    license: 'Apache-2.0',
  },
] as const;

export const MIT_LICENSE_NOTICE =
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.';

export const ISC_LICENSE_NOTICE =
  'Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS.';

export const APACHE_LICENSE_NOTICE =
  'Licensed under the Apache License, Version 2.0 (https://www.apache.org/licenses/LICENSE-2.0). Distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND.';

export const HELP_CONTENT: Record<AppLanguage, HelpGuideContent> = {
  ru: {
    overviewHeading: 'О приложении',
    overviewIntro:
      '«Перенос Фото 4.0» помогает быстро наводить порядок в личных фотоальбомах и альбомах сообществ ВКонтакте — как на компьютере, так и на телефоне.',
    featuresHeading: 'Главные возможности',
    features: [
      {
        title: 'Массовый перенос фотографий',
        description:
          'Переносите выбранные снимки или целые альбомы (включая «Сохранённые» и «Фотографии со стены») в пару кликов, а также создавайте новые скрытые альбомы прямо в приложении.',
      },
      {
        title: 'Работа с сообществами',
        description:
          'Управляйте альбомами всех групп и пабликов, где вы являетесь администратором, редактором или модератором.',
      },
      {
        title: 'Фильтрация, сортировка и новый порядок в ВК',
        description:
          'Находите нужные фото по описанию, дате, лайкам или комментариям, сортируйте их и сохраняйте новый порядок прямо в альбоме ВКонтакте.',
      },
      {
        title: 'Поиск одинаковых и похожих дубликатов',
        description:
          'Ищите точные копии и похожие снимки в одном альбоме или по всей странице, а «Умное выделение» само оставит лучшую копию в каждой группе.',
      },
      {
        title: 'Сохранение альбомов на устройство',
        description:
          'Скачивайте выбранные фото в максимальном качестве одним ZIP-архивом с удобной офлайн-галереей (на телефоне — в виде компактной HTML-галереи).',
      },
      {
        title: 'Надёжность и отмена действий',
        description:
          'Длительные задачи можно поставить на паузу и продолжить позже, даже если закрыть вкладку или пропадёт интернет. Последние 10 операций можно отменить в один клик.',
      },
    ],
    howToHeading: 'Как пользоваться: основные сценарии',
    howTos: [
      {
        id: 'move-personal',
        title: 'Перенести фото между альбомами',
        steps: [
          'В поле «Откуда» выберите альбом с фотографиями. Большие альбомы автоматически разбиваются на страницы по 500 фото.',
          'Отметьте нужные снимки: кликните по фото, используйте Shift+клик (или долгое нажатие на телефоне) для выделения диапазона, либо кнопки «Все», «Страница», «Текущие» и «Инверсия» (меняет выделение на текущей странице).',
          'Выделение сохраняется при переходе между страницами и при обновлении списка. На нижней панели отображается общее число выбранных фото в альбоме, а кнопка «Переместить» переносит сразу все отмеченные снимки со всех страниц (или весь альбом, если нажата кнопка «Все»).',
          'Выберите целевой альбом в поле «Куда» наверху или прямо на нижней панели (если фото уже выбраны, нажмите «Выбрать куда…» — откроется окно с поиском, быстрым выбором недавних альбомов и кнопкой «Создать», прокручивать список наверх не нужно).',
          'Нажмите «Переместить» на нижней панели и дождитесь завершения (прогресс и уведомления видны прямо над нижней панелью).',
        ],
        tip: 'В верхней шапке кнопка «Настройки вида» позволяет менять размер миниатюр (50%–200%) и включать отображение подписей под фото. При прокрутке длинного списка справа появляется кнопка «Наверх», а после перехода к шапке — кнопка «Вернуться», чтобы вернуться точно к месту, где вы остановились. Чтобы открыть фото во весь экран, нажмите значок лупы в правом верхнем углу миниатюры (в просмотре можно отмечать фото клавишей «Пробел»).',
      },
      {
        id: 'move-community',
        title: 'Навести порядок в альбомах сообщества',
        steps: [
          'В списке «Владелец альбомов» вверху экрана вместо «Мои альбомы» выберите нужное сообщество.',
          'Выберите альбомы «Откуда» и «Куда», отметьте фотографии и выполните перенос, сортировку или поиск дубликатов так же, как для личной страницы.',
        ],
        tip: 'В списке отображаются сообщества, в которых вы назначены администратором, редактором или модератором. Фотографии со стены группы отображаются в «Откуда» как «Фотографии сообщества»; перенос из служебных альбомов сообщества (стена и фото со страницы) необратим по ограничениям ВК. Если вы только что создали альбом прямо в ВК, нажмите кнопку обновления рядом со списком владельцев.',
      },
      {
        id: 'filter-sort-reorder',
        title: 'Отфильтровать, отсортировать и изменить порядок фото в ВК',
        steps: [
          'Выберите нужный альбом в списке «Откуда» и нажмите «Фильтр и сортировка».',
          'Задайте нужный порядок (по дате с разделителями по дням, по лайкам, по комментариям, случайно или в обратном порядке) и при необходимости укажите фильтры по тексту описания, датам или количеству лайков/комментариев.',
          'Нажмите «Применить», чтобы увидеть результат.',
          'Чтобы закрепить новый порядок прямо в ВКонтакте, выберите этот же обычный альбом и в списке «Куда», затем нажмите «Переупорядочить» внизу экрана.',
        ],
        tip: 'Служебные альбомы («Сохранённые», «Фотографии со стены», «Фотографии сообщества», фото профиля) в ВКонтакте не поддерживают изменение порядка. После сохранения нового порядка сортировка автоматически возвращается к порядку альбома.',
      },
      {
        id: 'duplicates',
        title: 'Найти и безопасно удалить дубликаты',
        steps: [
          'Если нужно проверить только один альбом — выберите его в списке «Откуда». Чтобы проверить сразу все альбомы и «Сохранённые», оставьте «Откуда» пустым («Альбом не выбран»).',
          'Нажмите «Поиск дубликатов». При необходимости настройте «Порог схожести» (по умолчанию 2% — хорошо находит одинаковые фото разного качества; 0% — только точные копии; 5–8% — похожие кадры с небольшими отличиями).',
          'Настройте приоритет правил «Умного выделения» (перетаскивайте пункты или используйте стрелки): например, сохранять фото с большим числом лайков, комментариев, более высоким разрешением или более ранней/поздней датой загрузки. Настройки сохраняются автоматически.',
          'Нажмите «Начать поиск». После завершения откроется список найденных групп дубликатов.',
          'Создайте временный скрытый альбом (например, «Дубликаты») кнопкой «Создать» рядом с полем «Куда».',
          'Нажмите кнопку «Все» — приложение автоматически выделит только лишние копии, оставив по одной лучшей фотографии в каждой группе. При желании проверьте и поправьте выделение вручную.',
          'Нажмите «Переместить». Когда перенос закончится, откройте временный альбом «Дубликаты» в ВКонтакте, ещё раз проверьте фото и удалите этот альбом стандартным способом ВК.',
        ],
        tip: 'Если хочется попробовать другой порог схожести, просто снова нажмите «Поиск дубликатов», измените ползунок и выберите «Повторить поиск» — группировка выполнится почти мгновенно, без повторной загрузки фото.',
      },
      {
        id: 'export',
        title: 'Сохранить альбом на компьютер или телефон',
        steps: [
          'Откройте нужный альбом в списке «Откуда» и выберите фотографии, которые хотите сохранить (поддерживается выбор с текущей и других просмотренных страниц; большие альбомы удобнее выгружать партиями).',
          'Выберите «Сохранить (экспорт)» в поле «Куда» наверху или на нижней панели.',
          'Нажмите «Сохранить» на нижней панели.',
        ],
        tip: 'На компьютере скачается ZIP-архив с фотографиями в максимальном доступном качестве, удобной страницей-галереей для офлайн-просмотра и файлом с описаниями и датами. В мобильном приложении ВКонтакте при ограничениях скачивания автоматически загрузится компактная HTML-галерея.',
      },
      {
        id: 'pause-undo',
        title: 'Приостановить задачу или отменить операцию',
        steps: [
          'Во время переноса, сортировки, поиска дубликатов или сохранения прямо над нижней панелью отображается карточка прогресса с кнопками «Пауза», «Продолжить» и «Отмена» (уже перенесённые фото сохранятся).',
          'Если вы случайно закрыли приложение или пропала сеть во время большой операции, просто откройте приложение снова — вверху появится баннер с кнопкой «Продолжить».',
          'Чтобы отменить уже выполненный перенос или изменение порядка, нажмите значок истории в левом верхнем углу экрана («История / Отмена») и выберите «Отменить перенос» или «Отменить порядок».',
        ],
        tip: 'В истории хранятся последние 10 операций. Кнопка «Очистить историю» удаляет только список записей и никак не затрагивает сами фотографии.',
      },
    ],
    faqHeading: 'Частые вопросы и решение проблем',
    faqs: [
      {
        id: 'faq-same-owner',
        question: 'Почему нельзя перенести фото с личной страницы в сообщество (или наоборот)?',
        answer:
          'ВКонтакте разрешает переносить фотографии только между альбомами одного владельца — внутри вашей страницы либо внутри одного и того же сообщества.',
      },
      {
        id: 'faq-saved-album',
        question: 'Какие ограничения есть у служебных альбомов («Сохранённые», стена и фото профиля сообщества)?',
        answer:
          'ВКонтакте позволяет переносить снимки из служебных альбомов («Сохранённые фотографии», «Фотографии сообщества» со стены группы и «Фотографии со страницы сообщества») в обычные альбомы, но запрещает переносить их обратно — поэтому отмена («История / Отмена») для них недоступна (в истории такие операции отмечены значком замка «Необратимо»). Текущую главную фотографию сообщества ВК также может не разрешить перенести. Личные «Фотографии на стене» вернуть обратно можно, но менять порядок фотографий ВК запрещает во всех служебных альбомах. Если вы переносили дубликаты сразу из нескольких альбомов, отмена вернёт на место фото из обычных альбомов и пропустит необратимые служебные.',
      },
      {
        id: 'faq-album-limit',
        question: 'Почему появляется ошибка о лимите в 10 000 фотографий?',
        answer:
          'В одном альбоме ВКонтакте может храниться не более 10 000 фотографий. Если выбранные фото не помещаются, создайте новый альбом или разделите перенос на несколько альбомов.',
      },
      {
        id: 'faq-no-groups',
        question: 'Моих сообществ нет в списке «Владелец альбомов»',
        answer:
          'Убедитесь, что вы являетесь администратором, редактором или модератором сообщества и выдали приложению доступ к сообществам при запуске. Если ранее вы отклонили этот доступ, перезапустите приложение и разрешите его в окне ВКонтакте.',
      },
      {
        id: 'faq-no-delete-btn',
        question: 'Почему нет кнопки прямого удаления дубликатов?',
        answer:
          'Удаление фотографий в ВКонтакте необратимо. Чтобы защитить ваши снимки от случайной потери, приложение предлагает безопасный способ: перенести лишние копии во временный скрытый альбом, просмотреть его при желании и удалить уже в самом ВКонтакте.',
      },
      {
        id: 'faq-background-interrupted',
        question: 'Что будет, если свернуть вкладку, закрыть приложение или пропадёт интернет?',
        answer:
          'На компьютере задачи продолжают работать даже в фоновой вкладке (прогресс отображается в её заголовке). Если интернет прервётся, задача автоматически встанет на паузу и продолжит работу после восстановления связи. Если вкладка или мобильное приложение закроются, прогресс сохранится на устройстве — при следующем открытии просто нажмите «Продолжить» на верхнем баннере.',
      },
      {
        id: 'faq-mobile-export',
        question: 'Почему на телефоне скачалась HTML-галерея вместо ZIP-архива?',
        answer:
          'Встроенный браузер мобильного приложения ВКонтакте ограничивает скачивание больших архивов. В этом случае приложение автоматически сохраняет лёгкую HTML-страницу с вашими фото и подписями. Для скачивания полноценного ZIP-архива с файлами фотографий откройте «Перенос Фото 4.0» в браузере на компьютере или выгружайте фото небольшими порциями.',
      },
      {
        id: 'faq-thumbs-errors',
        question: 'Не загружаются миниатюры или появляются ошибки при работе',
        answer:
          'Проверьте, не мешают ли блокировщики рекламы и скриптов работе сайта vk.ru (добавьте его в исключения). Также попробуйте нажать кнопку обновления страницы/списка альбомов или просто перезагрузить страницу в браузере. Если отдельное фото помечено как «Изображение недоступно», его оригинал можно открыть по ссылке прямо в ВКонтакте.',
      },
      {
        id: 'faq-fresh-albums',
        question: 'Я создал или изменил альбом в самом ВКонтакте, но здесь он не обновился',
        answer:
          'Нажмите кнопку обновления (круглая стрелка) рядом со списком «Владелец альбомов» — приложение сразу перечитает актуальный список альбомов и количество фотографий. Для обновления текущей страницы фото используйте кнопку «Обновить» на панели страниц.',
      },
      {
        id: 'faq-quick-access',
        question: 'Как быстро открывать приложение в следующий раз?',
        answer:
          'Нажмите «В избранное» в нижней части экрана — мини-приложение закрепится в разделе избранных сервисов ВКонтакте и всегда будет под рукой.',
      },
    ],
    supportHeading: 'Поддержка и благодарности',
    supportIntro:
      'Есть вопрос, идея или заметили ошибку? Напишите нам в официальную группу поддержки ВКонтакте.',
    supportAuthorLabel: 'Автор: Леонид Азаренков (vk.ru)',
    acknowledgementsHeading: 'Используемые открытые компоненты',
    acknowledgementsIntro:
      '«Перенос Фото 4.0» распространяется под лицензией MIT и использует перечисленные ниже компоненты с открытым исходным кодом.',
    appLicenseNotice: '© 2012–2026 Леонид Азаренков (Leonid Azarenkov). Лицензия MIT.',
    licensesAccordionTitle: 'Авторы и лицензии компонентов (MIT / ISC / Apache-2.0)',
    mitNoticeTitle: 'Уведомление о лицензии MIT',
    iscNoticeTitle: 'Уведомление о лицензии ISC',
    apacheNoticeTitle: 'Уведомление о лицензии Apache 2.0',
  },

  en: {
    overviewHeading: 'About the App',
    overviewIntro:
      'Move Photos 4.0 helps you quickly organize personal and community photo albums on VK — smoothly on desktop browsers, mobile browsers, and inside the VK mobile app.',
    featuresHeading: 'Highlighted Features',
    features: [
      {
        title: 'Batch Photo Moving',
        description:
          'Move selected photos or entire albums (including Saved Photos and Wall Photos) in a few clicks, and create new private albums right inside the app.',
      },
      {
        title: 'Community Album Management',
        description:
          'Manage albums for any VK community where you are an administrator, editor, or moderator.',
      },
      {
        title: 'Filter, Sort & Save New Album Order',
        description:
          'Find photos by caption text, upload date, likes, or comments, sort them any way you like, and save the new order directly back to your VK album.',
      },
      {
        title: 'Duplicate & Similar Photo Finder',
        description:
          'Detect exact copies and visually similar shots in one album or across your whole profile, with customizable Smart Select rules that automatically keep the best copy.',
      },
      {
        title: 'Album Export to Your Device',
        description:
          'Download selected photos in the highest available quality as a ZIP archive with an offline gallery page (or a lightweight HTML gallery on restricted mobile devices).',
      },
      {
        title: 'Pause, Resume & One-Click Undo',
        description:
          'Pause and resume long operations anytime — even after a network drop or closing the tab — and undo any of your last 10 moves or reorders in one click.',
      },
    ],
    howToHeading: 'Typical Use-Cases & How-Tos',
    howTos: [
      {
        id: 'move-personal',
        title: 'Move photos between albums',
        steps: [
          'Choose a source album in "From". Large albums are split into convenient pages of 500 photos.',
          'Select photos by clicking/tapping them. Use Shift+click (or press and hold on touchscreens) to select a range, or use the "All", "Page", "Visible", and "Invert" buttons (Invert flips selection on the current page).',
          'Photo selection is preserved when switching between pages or refreshing. The bottom bar shows the total selected count across the whole album, and "Move" moves all selected photos across all pages at once (or the entire album when "All" is enabled).',
          'Pick a destination album in "To" at the top or directly from the bottom bar (if photos are already selected, click "Choose target…" to open the picker with search, recent albums, and "Create" — no need to scroll back up).',
          'Click "Move" in the bottom bar and wait for the operation to finish (live progress and status notices stay visible right above the bottom bar).',
        ],
        tip: 'Use the "View Settings" button in the top header to resize thumbnails (50%–200%) or show photo captions under thumbnails. While scrolled down, use the floating "Top" button to jump to album selection and "Return" to jump right back to where you stopped. Click the magnifying glass on any thumbnail to open fullscreen view (press Space to toggle selection).',
      },
      {
        id: 'move-community',
        title: 'Organize community albums',
        steps: [
          'Open the "Album Owner" dropdown at the top and switch from "My Albums" to your community.',
          'Select "From" and "To" albums, pick photos, and move, sort, export, or scan for duplicates just like with personal albums.',
        ],
        tip: 'Only communities where you are an admin, editor, or moderator appear here. Community wall photos appear in "From" as the community wall album; moving photos out of community service albums (wall and community profile photos) cannot be undone due to VK restrictions. If you just created an album directly on VK, click the refresh button next to "Album Owner".',
      },
      {
        id: 'filter-sort-reorder',
        title: 'Filter, sort, and change photo order in VK',
        steps: [
          'Select a source album in "From" and click "Filter & Sort".',
          'Pick a sort order (by upload date with daily dividers, by likes, by comments, random shuffle, or reverse order) and optionally narrow results by description keyword, date range, or minimum likes/comments.',
          'Click "Apply" to view the sorted or filtered photos.',
          'To permanently save the new order in VK, select the exact same regular album in "To" as well, then click "Reorder" at the bottom.',
        ],
        tip: 'VK does not allow reordering service albums such as Saved Photos, Wall Photos, or Profile Photos. After saving the new order, sorting automatically resets to "Album order" so you see your saved layout.',
      },
      {
        id: 'duplicates',
        title: 'Find and safely clean up duplicate photos',
        steps: [
          'To scan a single album, select it in "From". To scan all regular albums and Saved Photos together, leave "From" set to "Album not selected".',
          'Click "Find Duplicates". Adjust the "Similarity threshold" if needed (default 2% catches identical photos in different quality; 0% finds exact matches only; 5–8% finds similar shots with minor visual differences).',
          'Customize the "Smart Select" priority rules (drag items or use arrow buttons) to decide which copy to keep in each group — by likes & reposts, comments, highest resolution, or upload date (Older or Newer). Your rules are saved automatically.',
          'Click "Start Scan". When scanning finishes, matching photos appear grouped together.',
          'Click "Create" next to "To" and make a temporary private album (for example, "Duplicates").',
          'Click "All" — Smart Select automatically marks only the extra copies, keeping the best photo in each group unselected. Review or adjust any selection manually if desired.',
          'Click "Move". Once finished, open the temporary "Duplicates" album on VK to double-check, then delete that album using VK\'s standard album deletion.',
        ],
        tip: 'Want to try a different similarity level? Open "Find Duplicates" again, move the slider, and click "Repeat Search" — results re-group almost instantly without re-downloading images.',
      },
      {
        id: 'export',
        title: 'Save (export) an album to your device',
        steps: [
          'Select a source album in "From" and mark the photos you want to save (works across the current and other visited pages; for large albums, exporting in smaller batches is recommended).',
          'Choose "Save (Export)" in "To" at the top or in the bottom destination picker.',
          'Click "Save" in the bottom bar.',
        ],
        tip: 'On desktop browsers, the app downloads a ZIP archive with full-quality photos, an offline gallery page, and a photo details file. Inside the VK mobile app, restricted downloads automatically fall back to a lightweight standalone HTML gallery.',
      },
      {
        id: 'pause-undo',
        title: 'Pause, resume, or undo an operation',
        steps: [
          'During any long operation, a progress card docked above the bottom bar lets you "Pause", "Resume", or "Abort" anytime. Already completed photos stay safely moved if you abort.',
          'If your connection drops or you accidentally close the app mid-task, reopen Move Photos 4.0 and click "Resume" on the banner at the top to continue right where you left off.',
          'To revert a completed move or reorder, click the history icon in the top-left corner ("History / Undo") and choose "Undo Move" or "Undo Reorder".',
        ],
        tip: 'History keeps your last 10 operations. Clicking "Clear history" only removes the history list and never changes your photos.',
      },
    ],
    faqHeading: 'Troubleshooting & FAQ',
    faqs: [
      {
        id: 'faq-same-owner',
        question: 'Why can\'t I move photos from my personal profile to a community (or vice versa)?',
        answer:
          'VK only allows moving photos between albums belonging to the same owner — either within your personal profile or within the same community.',
      },
      {
        id: 'faq-saved-album',
        question: 'What limitations apply to VK service albums (Saved Photos, Community Wall, Community Profile)?',
        answer:
          'VK allows moving photos out of Saved Photos, Community Wall, and Community Profile albums into regular albums, but blocks moving photos back into them — so Undo is unavailable (these entries appear with a "Locked" icon in History). VK may also prevent moving the active community avatar photo. Personal Wall photos can be moved back, though VK does not allow reordering any service album. If a Duplicates move included both regular and irreversible service albums, Undo restores all photos from regular albums and skips the non-reversible ones.',
      },
      {
        id: 'faq-album-limit',
        question: 'Why does the app warn about a 10,000-photo album limit?',
        answer:
          'VK limits every photo album to a maximum of 10,000 photos. If the destination album would exceed that limit, create a new album or split photos across multiple albums.',
      },
      {
        id: 'faq-no-groups',
        question: 'My communities do not appear in "Album Owner"',
        answer:
          'Make sure you are an administrator, editor, or moderator of the community and that you granted community permission when opening the app. If you declined it earlier, reload the app and allow community access when prompted.',
      },
      {
        id: 'faq-no-delete-btn',
        question: 'Why is there no direct "Delete" button for duplicates?',
        answer:
          'Deleting photos on VK is permanent and cannot be undone. To keep your photos safe from accidental loss, the app encourages moving unwanted copies into a temporary private album first so you can review and delete that album directly in VK.',
      },
      {
        id: 'faq-background-interrupted',
        question: 'What happens if I switch tabs, close the app, or lose internet during a task?',
        answer:
          'On desktop browsers, tasks keep running smoothly even while you work in another tab (live progress is shown in the browser tab title). If your internet disconnects, the task pauses automatically and resumes when you reconnect. If the tab or mobile app closes, progress is saved on your device so you can tap "Resume" on the top banner next time you open the app.',
      },
      {
        id: 'faq-mobile-export',
        question: 'Why did saving an album download an HTML gallery instead of a ZIP archive on mobile?',
        answer:
          'The built-in browser in the VK mobile app restricts large archive downloads. When that happens, the app automatically downloads a lightweight HTML gallery with your photos and captions. For a full ZIP archive with image files, open Move Photos 4.0 in a desktop browser or export smaller batches.',
      },
      {
        id: 'faq-thumbs-errors',
        question: 'Thumbnails are not loading or errors appear during actions',
        answer:
          'Check that ad blockers or script blockers are not interfering with vk.ru (whitelist vk.ru if needed). Try clicking the album/page refresh button or reloading the browser tab. If an individual photo shows "Image unavailable", you can still open the original photo on VK directly from fullscreen view.',
      },
      {
        id: 'faq-fresh-albums',
        question: 'I created or edited an album directly in VK, but it is not updated here',
        answer:
          'Click the refresh icon next to "Album Owner" to reload your latest album list and photo counts. To refresh photos on the current page, click "Refresh" on the pagination bar.',
      },
      {
        id: 'faq-quick-access',
        question: 'How can I open the app quickly next time?',
        answer:
          'Click "Add to Favorites" at the bottom of the app to pin Move Photos 4.0 to your VK Favorites for one-click access.',
      },
    ],
    supportHeading: 'Support & Acknowledgements',
    supportIntro:
      'Have a question, suggestion, or issue to report? Reach out in our official VK support community.',
    supportAuthorLabel: 'Author: Leonid Azarenkov (vk.ru)',
    acknowledgementsHeading: 'Open-Source Components',
    acknowledgementsIntro:
      'Move Photos 4.0 is distributed under the MIT License and incorporates the open-source software components listed below.',
    appLicenseNotice: 'Copyright (c) 2012-2026 Leonid Azarenkov. MIT License.',
    licensesAccordionTitle: 'Third-Party Credits & Licenses (MIT / ISC / Apache-2.0)',
    mitNoticeTitle: 'MIT License Notice',
    iscNoticeTitle: 'ISC License Notice',
    apacheNoticeTitle: 'Apache License 2.0 Notice',
  },
};
