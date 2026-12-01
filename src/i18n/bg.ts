/**
 * Every user-visible string in the app lives in this file (the custom ESLint rule
 * `local/no-ui-literals` enforces it). The UI language is Bulgarian.
 */

/** Bulgarian count form: 1 таб, 2 таба. */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const bg = {
  app: {
    title: 'Лабораторни бележки',
    loading: 'Зареждане…',
    errorTitle: 'Нещо се обърка',
    errorBody: 'Опитай да презаредиш страницата. Бележките ти са запазени на устройството.',
    reload: 'Презареди',
    dbBlocked: 'Приложението е обновено в друг прозорец. Презареди тази страница.',
    dbError: 'Хранилището на браузъра не е достъпно. Провери дали не е включен режим „инкогнито“.',
  },

  /** Installable app (PWA): manifest texts, install button, offline and update messages. */
  pwa: {
    shortName: 'Лаб. бележки',
    description: 'Лични бележки за лабораторните апарати',
    install: 'Инсталирай приложението',
    installTitle: 'Приложение',
    installHint: 'Инсталирай приложението, за да го отваряш като отделно приложение, и без интернет.',
    installManual:
      'Ако няма бутон: на телефона отвори менюто на Chrome (⋮) и избери „Добавяне към началния екран“ или „Инсталиране на приложението“. На компютъра натисни иконата за инсталиране вдясно в адресната лента.',
    installed: 'Приложението е инсталирано на това устройство.',
    dismiss: 'Скрий',
    offlineReady: 'Приложението вече работи и без интернет.',
    updateAvailable: 'Има нова версия',
    update: 'Обнови',
  },

  nav: {
    back: 'Назад',
    home: 'Към началото',
    search: 'Търсене',
    settings: 'Настройки',
    trash: 'Кошче',
    mainNav: 'Основна навигация',
  },

  common: {
    save: 'Запази',
    cancel: 'Отказ',
    close: 'Затвори',
    delete: 'Изтрий',
    edit: 'Редактирай',
    add: 'Добави',
    undo: 'Отмени',
    restore: 'Възстанови',
    done: 'Готово',
    optional: 'по желание',
    nameRequired: 'Въведи име.',
    moveUp: (name: string) => `Премести „${name}“ нагоре`,
    moveDown: (name: string) => `Премести „${name}“ надолу`,
    dragHandle: (name: string) => `Плъзни „${name}“, за да го преместиш`,
    genericError: 'Възникна грешка. Опитай отново.',
  },

  analyzers: {
    listTitle: 'Апарати',
    add: 'Добави апарат',
    addFirst: 'Добави първия апарат',
    loadSample: 'Зареди примерен апарат',
    emptyTitle: 'Все още няма апарати',
    emptyBody: 'Добави апарат и записвай как се въвеждат контроли, как се пускат проби и как се решават грешките.',
    selectHint: 'Избери апарат от списъка.',
    reorder: 'Подреди',
    reorderDone: 'Готово',
    reorderHint: 'Плъзни или използвай стрелките.',
    formTitleNew: 'Нов апарат',
    formTitleEdit: 'Редактиране на апарат',
    name: 'Име на апарата',
    namePlaceholder: 'напр. Биохимичен анализатор',
    model: 'Производител / модел',
    modelPlaceholder: 'напр. Roche cobas c 311',
    description: 'Описание',
    descriptionPlaceholder: 'Къде се намира, за какво се използва…',
    color: 'Цвят',
    create: 'Създай',
    edit: 'Редактирай апарата',
    delete: 'Изтрий апарата',
    created: (name: string) => `Апаратът „${name}“ е създаден`,
    deleted: (name: string) => `„${name}“ е преместен в кошчето`,
    confirmDeleteTitle: 'Изтриване на апарат',
    confirmDeleteBody: (name: string) =>
      `Апаратът „${name}“ и всичките му табове ще бъдат преместени в кошчето. Можеш да ги възстановиш в рамките на 30 дни.`,
    notFound: 'Апаратът не е намерен. Може би е изтрит.',
    tabCount: (n: number) => count(n, 'таб', 'таба'),
    count: (n: number) => count(n, 'апарат', 'апарата'),
  },

  tabs: {
    barLabel: 'Табове',
    add: 'Добави таб',
    manage: 'Подреди и редактирай табовете',
    manageTitle: 'Табове',
    manageHint: 'Докосни таб, за да го преименуваш, смениш цвета или изтриеш. Плъзни или използвай стрелките, за да смениш реда.',
    formTitleNew: 'Нов таб',
    formTitleEdit: 'Редактиране на таб',
    name: 'Име на таба',
    namePlaceholder: 'напр. Калибрации',
    scope: 'Къде да се добави?',
    scopeOne: 'Само за този апарат',
    scopeAll: 'За всички апарати',
    scopeAllHint: 'Всеки апарат получава собствено копие. Промените по-късно не се пренасят между апаратите.',
    edit: (name: string) => `Редактирай „${name}“`,
    delete: (name: string) => `Изтрий „${name}“`,
    addedOne: (name: string) => `Табът „${name}“ е добавен`,
    addedAll: (name: string, n: number) => `Табът „${name}“ е добавен към ${count(n, 'апарат', 'апарата')}`,
    deleted: (name: string) => `Табът „${name}“ е преместен в кошчето`,
    confirmDeleteTitle: 'Изтриване на таб',
    confirmDeleteBody: (name: string) =>
      `Табът „${name}“ и бележките в него ще бъдат преместени в кошчето. Можеш да го възстановиш в рамките на 30 дни.`,
    none: 'Този апарат няма табове.',
    lastChange: (date: string) => `Последна промяна: ${date}`,
    neverEdited: 'Още няма записани бележки',
    /** Default tabs for every new analyzer, in this exact order. */
    defaults: [
      'Как се въвеждат контроли',
      'Как се проследяват контролите',
      'Как се пускат пациентски проби',
      'Как се пускат успоредни',
      'Често възникващи грешки и как се разрешават',
      'Особености',
    ],
  },

  attachments: {
    title: 'Файлове',
    count: (n: number) => count(n, 'файл', 'файла'),
    add: 'Прикачи файл',
    camera: 'Снимай',
    hint: 'Снимки и PDF файлове до 25 МБ.',
    adding: (done: number, total: number) => `Добавяне на файлове… ${done} от ${total}`,
    added: (n: number) => (n === 1 ? 'Файлът е добавен' : `Добавени са ${n} файла`),
    tooLarge: (name: string) => `„${name}“ е по-голям от 25 МБ и не е добавен.`,
    unsupported: (name: string) => `„${name}“ не е снимка или PDF и не е добавен.`,
    readFailed: (name: string) => `„${name}“ не може да бъде прочетен.`,
    noSpace: 'Няма достатъчно място на устройството. Изтрий ненужни файлове и опитай отново.',
    photoName: (date: string) => `Снимка ${date}`,
    open: (name: string) => `Отвори „${name}“`,
    pdfBadge: 'PDF',
    pages: (n: number) => count(n, 'страница', 'страници'),
    viewer: 'Преглед на файл',
    position: (i: number, n: number) => `${i} от ${n}`,
    previous: 'Предишен файл',
    next: 'Следващ файл',
    download: 'Изтегли',
    rename: 'Преименувай',
    renameTitle: 'Преименуване на файл',
    name: 'Име на файла',
    delete: 'Изтрий файла',
    deleted: (name: string) => `„${name}“ е преместен в кошчето`,
    confirmDeleteTitle: 'Изтриване на файл',
    confirmDeleteBody: (name: string) =>
      `„${name}“ ще бъде преместен в кошчето. Можеш да го възстановиш в рамките на 30 дни.`,
    zoomIn: 'Увеличи',
    zoomOut: 'Намали',
    zoomReset: 'Цял екран',
    fitWidth: 'Побери по ширина',
    loading: 'Зареждане…',
    imageError: 'Снимката не може да бъде показана тук. Можеш да я изтеглиш.',
    pdfError: 'PDF файлът не може да бъде показан тук. Можеш да го изтеглиш.',
    pdfPassword: 'PDF файлът е защитен с парола и не може да бъде показан тук. Можеш да го изтеглиш.',
    pageNav: 'Страници',
    pageInput: 'Номер на страница',
    pageOf: (n: number) => `от ${n}`,
    prevPage: 'Предишна страница',
    nextPage: 'Следваща страница',
    pageLabel: (i: number) => `Страница ${i}`,
  },

  editor: {
    loading: 'Зареждане на редактора…',
    placeholder: 'Започни да пишеш…',
    label: (tabName: string) => `Бележки: ${tabName}`,
    toolbar: 'Форматиране',
    undo: 'Отмени',
    redo: 'Върни',
    bold: 'Удебелен',
    italic: 'Курсив',
    underline: 'Подчертан',
    highlight: 'Маркер',
    heading2: 'Заглавие',
    heading3: 'Подзаглавие',
    bulletList: 'Списък с точки',
    orderedList: 'Номериран списък',
    taskList: 'Списък с отметки',
    link: 'Връзка',
    openLink: 'Отвори връзката',
    insertTable: 'Вмъкни таблица',
    addRow: 'Добави ред',
    deleteRow: 'Изтрий реда',
    addColumn: 'Добави колона',
    deleteColumn: 'Изтрий колоната',
    deleteTable: 'Изтрий таблицата',
    clearFormatting: 'Изчисти форматирането',
    saving: 'Запазване…',
    saved: 'Запазено',
    unsaved: 'Незапазени промени',
    saveError: 'Грешка при запис. Опитвам отново…',
    taskCheckbox: (text: string) => `Отметка: ${text || 'празен ред'}`,
    linkTitle: 'Връзка',
    linkUrl: 'Адрес',
    linkPlaceholder: 'https://',
    linkInvalid: 'Въведи адрес, започващ с https://, http://, mailto: или tel:',
    linkRemove: 'Премахни връзката',
  },

  search: {
    title: 'Търсене',
    label: 'Търси',
    placeholder: 'Търси в апарати, табове и бележки',
    hint: 'Търсенето не прави разлика между главни и малки букви и намира и части от думи.',
    noResults: (q: string) => `Няма резултати за „${q}“`,
    resultCount: (n: number) => count(n, 'резултат', 'резултата'),
    analyzerResult: 'Апарат',
    clear: 'Изчисти',
  },

  trash: {
    title: 'Кошче',
    info: 'Изтритите апарати и табове се пазят тук 30 дни, след което се изтриват окончателно.',
    empty: 'Кошчето е празно.',
    kindAnalyzer: (tabs: number, files: number) =>
      `Апарат · ${count(tabs, 'таб', 'таба')}${files ? ` · ${count(files, 'файл', 'файла')}` : ''}`,
    kindTab: (analyzerName: string, files: number) =>
      `Таб в „${analyzerName}“${files ? ` · ${count(files, 'файл', 'файла')}` : ''}`,
    kindAttachment: (tabName: string, analyzerName: string) => `Файл в „${tabName}“ · „${analyzerName}“`,
    deletedOn: (date: string, daysLeft: number) =>
      `Изтрито на ${date} · ${daysLeft <= 1 ? 'изтрива се окончателно до 1 ден' : `остават ${daysLeft} дни`}`,
    deleteForever: 'Изтрий завинаги',
    emptyTrash: 'Изпразни кошчето',
    confirmEmptyTitle: 'Изпразване на кошчето',
    confirmEmptyBody: 'Всичко в кошчето ще бъде изтрито окончателно. Това не може да бъде отменено.',
    confirmForeverTitle: 'Окончателно изтриване',
    confirmForeverBody: (name: string) => `„${name}“ ще бъде изтрит окончателно. Това не може да бъде отменено.`,
    restored: (name: string) => `„${name}“ е възстановен`,
    purged: 'Изтрито окончателно',
    untitled: 'Без име',
  },

  settings: {
    title: 'Настройки',
    appearance: 'Изглед',
    theme: 'Тема',
    themeLight: 'Светла',
    themeDark: 'Тъмна',
    themeSystem: 'Като системата',
    template: 'Табове за нов апарат',
    templateHint:
      'Тези табове се създават автоматично за всеки нов апарат. Промените не засягат вече създадените апарати.',
    templateAdd: 'Добави таб в шаблона',
    templateEmpty: 'Шаблонът е празен. Новите апарати ще се създават без табове.',
    templateReset: 'Възстанови табовете по подразбиране',
    templateResetTitle: 'Възстановяване на шаблона',
    templateResetBody: 'Шаблонът ще бъде върнат към шестте таба по подразбиране.',
    templateResetConfirm: 'Възстанови',
    storage: 'Съхранение',
    storagePersisted: 'Браузърът няма да изтрие данните автоматично.',
    storageNotPersisted:
      'Браузърът може да изтрие данните при недостиг на място. Инсталирай приложението и прави резервни копия.',
    storageUnknown: 'Браузърът не съобщава дали данните са защитени.',
    storageUsage: (used: string, quota: string) => `Използвани ${used} от ${quota}`,
    sample: 'Примерни данни',
    sampleHint: 'Създава апарат с примерни бележки, за да видиш как изглежда приложението. Можеш да го изтриеш по всяко време.',
    about: 'За приложението',
    aboutBody: 'Всички бележки се пазят само на това устройство. Няма реклами и проследяване.',
    version: (v: string) => `Версия ${v}`,
  },

  colors: {
    label: 'Цвят',
    none: 'Без цвят',
    custom: 'Друг цвят',
    names: {
      blue: 'Синьо',
      sky: 'Небесносиньо',
      teal: 'Синьозелено',
      green: 'Зелено',
      olive: 'Маслинено',
      amber: 'Кехлибар',
      orange: 'Оранжево',
      red: 'Червено',
      pink: 'Розово',
      purple: 'Лилаво',
      indigo: 'Индиго',
      slate: 'Графит',
    },
  },

  dnd: {
    instructions:
      'За да преместиш елемент, натисни интервал или Enter, премести го със стрелките и натисни отново интервал или Enter. Escape отказва.',
    pickedUp: (name: string) => `Взет е „${name}“.`,
    over: (name: string, position: number) => `„${name}“ е на позиция ${position}.`,
    dropped: (name: string, position: number) => `„${name}“ е поставен на позиция ${position}.`,
    cancelled: (name: string) => `Преместването на „${name}“ е отменено.`,
  },

  dates: {
    locale: 'bg-BG',
    today: (time: string) => `днес, ${time}`,
    yesterday: (time: string) => `вчера, ${time}`,
  },

  units: {
    bytes: ['Б', 'КБ', 'МБ', 'ГБ'],
  },

  /** Content of the optional sample analyzer ("Зареди примерен апарат"). */
  sample: {
    name: 'Примерен анализатор',
    model: 'Производител / модел 100',
    description: 'Примерни бележки, за да видиш как работи приложението. Изтрий го, когато вече не ти трябва.',
    tabs: [
      {
        name: 'Как се въвеждат контроли',
        blocks: [
          { h: 'Нов лот контроли' },
          {
            ol: [
              'Отвори менюто „QC“ и избери „Контроли“.',
              'Натисни „Нов лот“ и сканирай баркода от листовката.',
              'Провери целевите стойности и SD за всяко ниво.',
              'Запази и пусни контролите веднъж, за да потвърдиш въвеждането.',
            ],
          },
          { p: 'Пази листовката, докато лотът е в употреба.' },
        ],
      },
      {
        name: 'Как се проследяват контролите',
        blocks: [
          { p: 'Контролите се преглеждат всяка сутрин, преди да се пуснат пациентски проби.' },
          {
            ul: [
              'Графика на Levey-Jennings за всяко ниво',
              'Правила на Westgard: 1-2s е предупреждение, 1-3s и 2-2s са за отхвърляне',
              'Всяко коригиращо действие се записва в дневника',
            ],
          },
        ],
      },
      {
        name: 'Как се пускат пациентски проби',
        blocks: [
          {
            tasks: [
              ['Контролите за деня са в граници', true],
              ['Пробите са центрофугирани', false],
              ['Баркодовете са сканирани', false],
              ['Резултатите с флагове са прегледани', false],
            ],
          },
        ],
      },
      {
        name: 'Как се пускат успоредни',
        blocks: [
          { p: 'Успоредни проби се пускат при смяна на лот реагент или след сервизна намеса.' },
          {
            ol: [
              'Избери 5 пациентски проби с различни стойности.',
              'Пусни ги със стария и с новия лот.',
              'Сравни разликите с допустимите граници.',
            ],
          },
        ],
      },
      {
        name: 'Често възникващи грешки и как се разрешават',
        blocks: [
          {
            table: [
              ['Грешка', 'Причина', 'Решение'],
              ['Ниско ниво на реагент', 'Реагентът свършва', 'Смени бутилката и калибрирай при нужда'],
              ['Съсирек в пробата', 'Недобре центрофугирана проба', 'Центрофугирай отново и повтори'],
              ['Температурна грешка', 'Отворен капак', 'Затвори капака, изчакай 10 минути и повтори'],
            ],
          },
        ],
      },
      {
        name: 'Особености',
        blocks: [{ p: 'Тук записвай всичко, което е специфично за този апарат.' }],
      },
    ],
  },
} as const;

