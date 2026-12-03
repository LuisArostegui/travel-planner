import type { ActivityCategory } from '../domain'

/**
 * Spanish interface copy. Every user-facing string lives here so the UI can be
 * translated later without touching components (decision D-27).
 */
const hiddenNote = 'No coincide con la búsqueda o los filtros, así que no se muestra.'

export const strings = {
  locale: 'es-ES',
  appName: 'Travel Planner',
  documentTitle: (page?: string) => (page ? `${page} · Travel Planner` : 'Travel Planner'),
  skipToContent: 'Saltar al contenido',
  nav: {
    label: 'Principal',
    home: 'Travel Planner, ir a Mis viajes',
    newTrip: 'Nuevo viaje',
  },
  offline: {
    notice:
      'Sin conexión. Puedes ver tus viajes, pero no guardar cambios. Los enlaces y mapas necesitan conexión.',
    /** Next to saved links and "Abrir en…" while offline (TP-25). */
    linksNeedConnection: 'Sin conexión: estos enlaces se abrirán cuando vuelvas a tener conexión.',
    mapsNeedConnection: 'Sin conexión: los mapas necesitan conexión para abrirse.',
    whatsAppNeedsConnection: 'Sin conexión: WhatsApp necesita conexión. Llamar y copiar funcionan.',
  },
  update: {
    message: 'Hay una versión nueva de Travel Planner.',
    apply: 'Actualizar',
    later: 'Más tarde',
    /** The update check failed while online: most likely the Cloudflare Access session expired (TP-18). */
    checkFailed:
      'No se ha podido buscar una versión nueva. Si tu sesión ha caducado, vuelve a iniciarla para recibir actualizaciones. Tus viajes siguen en tu cuenta; guarda antes lo que estés editando.',
    signIn: 'Iniciar sesión de nuevo',
  },
  home: {
    title: 'Mis viajes',
    intro: 'Organiza cada viaje día a día, como una ruta.',
    loading: 'Cargando tus viajes…',
    emptyTitle: 'Tu primera ruta empieza aquí',
    emptyBody:
      'Crea un viaje con su destino. Las fechas pueden esperar: mientras tanto, guarda ideas.',
    storageNote: 'Tus viajes se guardan en tu cuenta: los verás en el móvil y en el ordenador.',
    groups: {
      inProgress: 'En curso',
      upcoming: 'Próximos',
      undated: 'Sin fecha',
      past: 'Pasados',
    },
    todayTag: (day: number, total: number) => `Hoy, día ${String(day)} de ${String(total)}`,
    seeToday: 'Ver hoy',
    /** Visually hidden after "Ver hoy" so each link has its own name: "Ver hoy en Lisboa". */
    seeTodayContext: (name: string) => `en ${name}`,
  },
  newTrip: {
    title: 'Nuevo viaje',
    intro: 'Solo el destino es obligatorio. Lo demás puede esperar.',
    destinationLabel: 'Destino',
    nameLabel: 'Nombre del viaje',
    optional: '(opcional)',
    nameHelp: 'Si lo dejas vacío, se usa el destino.',
    datesLegend: 'Fechas',
    datesHelp:
      'Van juntas: ida y vuelta, o ninguna. Sin fechas, el viaje guarda ideas e información útil.',
    startLabel: 'Ida',
    endLabel: 'Vuelta',
    currencyLabel: 'Moneda',
    currencies: {
      EUR: 'Euro (€)',
      USD: 'Dólar estadounidense ($)',
      JPY: 'Yen japonés (¥)',
      GBP: 'Libra esterlina (£)',
    } as const,
    submit: 'Crear viaje',
    /** Shown on the submit button while the trip is being written. */
    saving: 'Guardando…',
    cancel: 'Cancelar',
    errors: {
      destinationRequired: 'Escribe un destino, por ejemplo «Lisboa».',
      startMissing: 'Añade también la fecha de ida, o borra la de vuelta.',
      endMissing: 'Añade también la fecha de vuelta, o borra la de ida.',
      dateInvalid: 'Esta fecha no es válida. Corrígela o bórrala.',
      endBeforeStart: (end: string, start: string) =>
        `La vuelta (${end}) es anterior a la ida (${start}). Elige una vuelta igual o posterior.`,
    },
    saveErrorTitle: 'No se ha podido guardar el viaje',
    saveErrorBody:
      'Tus datos siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
    saveErrorKept: 'Tus datos siguen en el formulario.',
  },
  trip: {
    loading: 'Cargando el viaje…',
    notFoundTitle: 'No encontramos este viaje',
    notFoundBody: 'Puede que se haya borrado o que el enlace no sea correcto.',
    loadErrorTitle: 'No se ha podido cargar el viaje',
    undated: 'Sin fechas',
    dayCount: (count: number) => (count === 1 ? '1 día' : `${String(count)} días`),
    edit: 'Editar viaje',
    today: 'Hoy',
    dayOfTrip: (x: number, n: number) => `día ${String(x)} de ${String(n)}`,
    dayTitle: (n: number) => `Día ${String(n)}`,
    routeLabel: 'Ruta por días',
    dayPickerLabel: 'Saltar a un día',
    emptyDay: 'Aún no hay actividades este día.',
    noRouteTitle: 'Aún no hay ruta',
    noRouteBody: 'La ruta organiza el viaje por días. Necesita fechas de ida y vuelta.',
    addDates: 'Añadir fechas',
    untimed: 'Sin hora',
    approxAt: (time: string) => `hacia las ${time}`,
    routeLimited: (total: number, shown: number) =>
      `Este viaje dura ${String(total)} días; la ruta muestra los primeros ${String(shown)}.`,
  },
  /** Mobile tab bar of the trip page (desktop shows every section at once). */
  tripTabs: {
    label: 'Secciones del viaje',
    route: 'Ruta',
    ideas: 'Ideas',
    info: 'Info',
  },
  ideas: {
    title: 'Ideas',
    empty: 'Apunta aquí lo que te gustaría hacer aunque aún no sepas cuándo.',
    add: 'Nueva idea',
    addTitle: 'Nueva idea',
    added: 'Idea añadida',
    subtotal: (amount: string) => `${amount} en ideas`,
    subtotalNote: 'No suma al coste de los días ni al total del viaje.',
    noMatches: 'Ninguna idea coincide',
    place: 'Colocar en un día…',
    placeTitle: (title: string) => `Colocar «${title}»`,
    dayLegend: 'Día',
    activityCount: (count: number) =>
      count === 0
        ? 'sin actividades'
        : count === 1
          ? '1 actividad'
          : `${String(count)} actividades`,
    timeHelp: 'Formato hh:mm, por ejemplo 16:00. Sin hora ni «hacia las» va al final del día.',
    dayRequired: 'Elige un día.',
    placeSubmit: 'Colocar',
    placing: 'Colocando…',
    placed: (n: number) => `Colocada en el día ${String(n)}`,
    needDates: 'Para colocar ideas en días, el viaje necesita fechas.',
    returnToIdeas: 'Devolver a ideas',
    returned: 'Devuelta a Ideas con todos sus datos',
    deleteBody: 'Se borrará de Ideas. No se puede deshacer.',
    cancel: 'Cancelar',
  },
  stays: {
    label: 'Estancia',
    add: 'Añadir estancia',
    needDates: 'Las estancias necesitan las fechas del viaje.',
    sleepingAt: (name: string) => `Duermes en ${name}`,
    /** Visually hidden after a night row or band: "Estancia: Hotel Alfama, del 12 al 15 de marzo". */
    description: (name: string, from: string, to: string) =>
      `Estancia: ${name}, del ${from} al ${to}`,
    checkIn: (name: string) => `Entrada · ${name}`,
    checkOut: (name: string) => `Salida · ${name}`,
    nightsToCover: (n: number) =>
      n === 1 ? 'Falta 1 noche por cubrir' : `Faltan ${String(n)} noches por cubrir`,
    nightSlot: '¿Dónde duermes esta noche?',
    pendingNightsLabel: 'Noches por cubrir',
    /** After the count when three nights or fewer are left: "Faltan 2 noches por cubrir (13 mar y 14 mar)". */
    pendingDates: (list: string) => `(${list})`,
    /** Second line of a night in the pending list, under its date. */
    pendingDay: (day: number) => `Día ${String(day)}`,
    pendingBeyond: (n: number) =>
      n === 1
        ? '1 noche más después del último día mostrado.'
        : `${String(n)} noches más después del último día mostrado.`,
    beyondRoute: 'Estancias después del último día mostrado:',
    notNeeded: 'No hace falta',
    /** Visually hidden after "No hace falta" and "Añadir estancia" in a night slot. */
    forNight: (date: string) => `la noche del ${date}`,
    nightDismissed: 'Aviso descartado para esta noche',
    overlapsHere: 'Se solapa con otra estancia esta noche',
    nightsRange: (first: string, last: string) => `${first} al ${last}`,
    overlap: (name: string, nights: string, count: number) =>
      `Se solapa con «${name}» ${count === 1 ? 'la noche del' : 'las noches del'} ${nights}.`,
    saveAnyway: 'Puedes guardarla igualmente.',
    newTitle: 'Nueva estancia',
    editTitle: (name: string) => `Editar «${name}»`,
    nameLabel: 'Nombre',
    namePlaceholder: 'Ej.: Hotel Alfama',
    checkInLabel: 'Entrada',
    checkOutLabel: 'Salida',
    checkInTimeLabel: 'Hora de entrada',
    checkOutTimeLabel: 'Hora de salida',
    datesHelp: (from: string, to: string) => `Dentro del viaje, del ${from} al ${to}.`,
    phoneLabel: 'Teléfono',
    phoneHelp: 'Con prefijo internacional (+351…) para poder abrir WhatsApp.',
    noteLabel: 'Notas',

    save: 'Guardar estancia',
    saving: 'Guardando…',
    cancel: 'Cancelar',
    saved: 'Estancia guardada',
    edit: 'Editar estancia',
    delete: 'Borrar estancia',
    deleted: 'Estancia borrada',
    deleteErrorTitle: 'No se ha podido borrar la estancia',
    deleteErrorKept: 'La estancia sigue guardada.',
    deleteErrorBody:
      'La estancia sigue guardada. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
    close: 'Cerrar',
    nights: (n: number) => (n === 1 ? '1 noche' : `${String(n)} noches`),
    range: (from: string, to: string) => `Del ${from} al ${to}`,
    checkInAt: (time: string) => `Entrada a las ${time}`,
    checkOutAt: (time: string) => `Salida a las ${time}`,
    costNote: 'Cuenta entera en el total del viaje, no en los días.',
    phoneTitle: 'Teléfono',
    codeTitle: 'Código de reserva',
    noteTitle: 'Notas',
    costTitle: 'Coste',
    errors: {
      nameRequired: 'Escribe un nombre para la estancia.',
      dateRequired: 'Elige una fecha.',
      dateInvalid: 'Esta fecha no es válida.',
      outsideTrip: 'Tiene que estar dentro de las fechas del viaje.',
      checkOutNotAfter: 'La salida tiene que ser posterior a la entrada.',
    },
  },
  info: {
    title: 'Información útil',
    summary: (notes: number, contacts: number) =>
      [
        notes === 1 ? '1 nota' : `${String(notes)} notas`,
        contacts === 1 ? '1 contacto' : `${String(contacts)} contactos`,
      ].join(' · '),
    empty: 'Guarda aquí lo que quieras tener siempre a mano: seguro, anfitrión, códigos de acceso.',
    privacy: 'No guardes contraseñas ni datos de tarjeta: se guardan sin cifrar en tu cuenta.',
    notesTitle: 'Notas fijadas',
    pinnedLabel: 'Nota fijada',
    addNote: 'Añadir nota',
    noteLabel: 'Texto de la nota',
    saveNote: 'Guardar nota',
    noteSaved: 'Nota guardada',
    noteDeleted: 'Nota borrada',
    /** "Editar" and "Borrar" plus a hidden "nota N", so each button has its own name. */
    edit: 'Editar',
    delete: 'Borrar',
    whichNote: (n: number) => `nota ${String(n)}`,
    whichContact: (name: string) => `contacto ${name}`,
    contactsTitle: 'Contactos',
    addContact: 'Añadir contacto',
    nameLabel: 'Nombre',
    namePlaceholder: 'Ej.: Seguro de viaje',
    phoneLabel: 'Teléfono',
    emailLabel: 'Correo',
    contactNoteLabel: 'Nota',
    saveContact: 'Guardar contacto',
    contactSaved: 'Contacto guardado',
    contactDeleted: 'Contacto borrado',
    cancel: 'Cancelar',
    saving: 'Guardando…',
    errors: {
      noteRequired: 'Escribe el texto de la nota.',
      nameRequired: 'Escribe un nombre para el contacto.',
    },
  },
  checklist: {
    title: 'Tareas',
    label: 'Nueva tarea',
    placeholder: 'Ej.: Reservar entradas',
    add: 'Añadir tarea',
    adding: 'Guardando…',
    added: 'Tarea añadida.',
    empty: 'Apunta lo que quieras dejar hecho antes de salir: reservas, seguros, documentos.',
    required: 'Escribe una tarea.',
    saveErrorTitle: 'No se ha podido guardar la tarea',
    saveErrorKept: 'La lista sigue como estaba.',
    saveErrorBody: 'La lista sigue como estaba. Vuelve a intentarlo.',
  },
  contactActions: {
    call: 'Llamar',
    whatsApp: 'WhatsApp',
    email: 'Correo',
    copyPhone: 'Copiar teléfono',
    copyEmail: 'Copiar correo',
    phoneCopied: 'Teléfono copiado',
    emailCopied: 'Correo copiado',
    copyFailed: (text: string) => `No se ha podido copiar. Es ${text}.`,
    phoneInvalid:
      'Este teléfono no es válido. Usa números, espacios y un + inicial, entre 6 y 15 cifras.',
    emailInvalid: 'Este correo no es válido. Escríbelo como nombre@ejemplo.com.',
  },
  notice: {
    undoFailed: 'No se ha podido deshacer: lo que ibas a recuperar ya ha cambiado.',
    failed:
      'No se ha podido guardar el cambio. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
    undo: 'Deshacer',
    undone: 'Cambio deshecho',
    showOnRoute: 'Ver en la ruta',
    close: 'Cerrar aviso',
  },
  /** Visually hidden after every link that opens in a new tab. */
  newTab: '(se abre en otra pestaña)',
  links: {
    legend: 'Enlaces',
    help: 'Reservas, entradas o free tours. Sin etiqueta se muestra el dominio, por ejemplo civitatis.com.',
    urlLabel: (n: number) => `Dirección del enlace ${String(n)}`,
    urlPlaceholder: 'https://…',
    labelLabel: (n: number) => `Etiqueta del enlace ${String(n)}`,
    labelPlaceholder: 'Ej.: Entradas',
    add: 'Añadir enlace',
    moveUp: 'Subir',
    moveDown: 'Bajar',
    remove: 'Quitar',
    /** Visually hidden after "Subir", "Bajar" and "Quitar" so each button has its own name. */
    which: (n: number) => `enlace ${String(n)}`,
    moved: (position: number, total: number) =>
      `Enlace movido a la posición ${String(position)} de ${String(total)}`,
    removed: 'Enlace quitado. Guarda los cambios para confirmarlo.',
    savedTitle: 'Enlaces guardados',
    errors: {
      linkRequired: 'Escribe la dirección del enlace o quítalo.',
      linkInvalid: 'Esta dirección no es válida. Escríbela como https://ejemplo.com.',
      linkProtocol: 'Solo se admiten enlaces que empiecen por http o https.',
    },
  },
  location: {
    openIn: 'Abrir en…',
    apps: { google: 'Google Maps', apple: 'Apple Maps', waze: 'Waze' },
    copyCoordinates: 'Copiar coordenadas',
    copied: 'Coordenadas copiadas',
    copyFailed: (coordinates: string) =>
      `No se ha podido copiar. Las coordenadas son ${coordinates}.`,
  },
  budget: {
    tripTitle: 'Coste previsto del viaje',
    noTotal: 'Aún sin costes en la ruta ni en estancias',
    inActivities: (amount: string) => `${amount} en actividades`,
    inStays: (amount: string) => `${amount} en estancias`,
    inIdeas: (amount: string) => `${amount} en ideas (aparte)`,
    /** Visually hidden before the day's total in its heading. */
    dayCost: 'coste del día',
    /** Visually hidden before an activity's cost in its card. */
    activityCost: 'coste',
  },
  categories: {
    transport: 'Transporte',
    food: 'Comida',
    visit: 'Visita',
  } satisfies Record<ActivityCategory, string>,
  find: {
    label: 'Buscar y ordenar',
    searchLabel: 'Buscar actividades',
    searchPlaceholder: 'Ej.: tranvía, AB12',
    categoriesLegend: 'Categorías',
    sortLabel: 'Ordenar',
    sorts: { time: 'Por hora', category: 'Por categoría', cost: 'Por coste' },
    results: (shown: number, total: number) =>
      `${String(shown)} de ${String(total)} ${shown === 1 ? 'actividades coincide' : 'actividades coinciden'}`,
    noResults: 'Ninguna actividad coincide',
    clear: 'Quitar búsqueda y filtros',
    cleared: 'Búsqueda y filtros quitados',
    noMatchesDay: 'Sin coincidencias',
    /** Where the matches are, since phones show one tab at a time (TP-21). */
    breakdown: (route: number, ideas: number) =>
      `${String(route)} en la ruta · ${String(ideas)} en Ideas`,
    showIn: { route: 'Ver en Ruta', ideas: 'Ver en Ideas' },
    hidden: hiddenNote,
    withHidden: (text: string) => `${text}. ${hiddenNote}`,
  },
  /** The day map: a dialog with a map and the day's numbered stops (TP-30). */
  dayMap: {
    open: 'Mapa',
    /** Visually hidden after "Mapa". */
    openDay: (n: number) => `del día ${String(n)}`,
    title: (n: number) => `Mapa del día ${String(n)}`,
    close: 'Cerrar',
    missing: (n: number) =>
      n === 1 ? 'Falta 1 parada por ubicar.' : `Faltan ${String(n)} paradas por ubicar.`,
    missingHelp: 'Para verlas en el mapa, añade sus coordenadas o un enlace de Google Maps.',
    fullDay:
      'El mapa muestra el día completo por hora, sin la búsqueda, los filtros ni el orden elegido.',
    addressOnly: 'Solo dirección',
    noLocation: 'Sin ubicación',
    listLabel: (n: number) => `Paradas del día ${String(n)}`,
    mapLabel: (n: number) => `Mapa del día ${String(n)}, con las paradas numeradas`,
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    failed: 'No se ha podido cargar el mapa. La lista de paradas sigue disponible.',
    attribution: '© Colaboradores de OpenStreetMap',
  },
  /** The summary of today's next timed activity at the top of today's day (TP-28). */
  next: {
    title: 'Siguiente',
    none: 'No quedan actividades con hora hoy.',
  },
  activity: {
    add: 'Añadir actividad',
    addFirst: 'Añadir la primera actividad',
    addTitle: (n: number) => `Nueva actividad en el día ${String(n)}`,
    nameLabel: 'Nombre',
    namePlaceholder: 'Ej.: Castillo de San Jorge',
    timeLabel: 'Hora',
    timePlaceholder: 'hh:mm',
    optional: '(opcional)',
    timeHelp: 'Formato hh:mm, por ejemplo 09:30. Sin hora ni «hacia las» va al final del día.',
    approxTimeLabel: 'Hacia las',
    approxTimeHelp: 'Solo coloca la actividad en el día; no es una hora fija.',
    timeFormat: 'Formato hh:mm, por ejemplo 09:30.',
    submitAdd: 'Añadir',
    adding: 'Añadiendo…',
    close: 'Cerrar',
    added: (n: number) => `Actividad añadida al día ${String(n)}`,
    costLabel: (symbol: string) => `Coste en ${symbol}`,
    costHelp: 'Vacío si no tiene coste; 0 si es gratis.',
    categoryLabel: 'Categoría',
    noCategory: 'Sin categoría',
    locationLabel: 'Ubicación',
    locationPlaceholder: 'Dirección, coordenadas o enlace',
    locationHelp:
      'Una dirección, unas coordenadas como 38.7139, -9.1334 o un enlace de Google Maps.',
    bookingCodeLabel: 'Código de reserva',
    save: 'Guardar cambios',
    saving: 'Guardando…',
    cancel: 'Cancelar',
    saved: 'Cambios guardados',
    copy: 'Copiar código',
    copied: 'Código copiado',
    copyFailed: (code: string) => `No se ha podido copiar. El código es ${code}.`,
    deleteOpen: 'Borrar actividad…',
    deleteTitle: (title: string) => `¿Borrar «${title}»?`,
    deleteBody: (n: number) => `Se borrará de Día ${String(n)}. No se puede deshacer.`,
    deleteConfirm: 'Borrar actividad',
    deleting: 'Borrando…',
    deleted: 'Actividad borrada',
    errors: {
      titleRequired: 'Escribe un nombre para la actividad.',
      timeInvalid: 'Esta hora no es válida. Corrígela o bórrala.',
      timeAndApprox: 'Elige una hora fija o «hacia las», no las dos.',
      costInvalid: 'Escribe solo el importe, por ejemplo 12,50.',
      costNegative: 'El coste no puede ser negativo.',
      costDecimals: 'Este importe tiene más decimales de los que admite la moneda del viaje.',
      costTooHigh: 'Este importe es demasiado alto. Revísalo.',
      coordinatesOutOfRange:
        'Estas coordenadas no existen: la latitud va de -90 a 90 y la longitud de -180 a 180.',
      coordinatesUnreadable:
        'No entendemos estas coordenadas. Escríbelas con punto decimal, por ejemplo 38.7139, -9.1334.',
      notMapsLink: 'Solo se admiten enlaces de Google Maps. Pega una dirección o unas coordenadas.',
      mapsShortLink:
        'No podemos leer un enlace corto de Google Maps. Ábrelo y copia el enlace completo, la dirección o las coordenadas.',
      mapsLinkUnreadable:
        'Este enlace de Google Maps no tiene coordenadas ni dirección. Pega una dirección o unas coordenadas.',
      tooLong: 'Esta dirección es demasiado larga. Acórtala a 500 caracteres.',
    },
    staleTitle: 'Este viaje ha cambiado en otro dispositivo o pestaña',
    staleBody:
      'No hemos guardado el cambio para no pisar el que se hizo allí. Recarga el viaje para ver la versión actual.',
    reload: 'Recargar el viaje',
    goneTitle: 'Este viaje ya no existe',
    goneBody: 'Se ha borrado en otro dispositivo o pestaña.',
    goToTrips: 'Ir a Mis viajes',
    saveErrorTitle: 'No se ha podido guardar',
    saveErrorKept: 'Tus datos siguen en el formulario.',
    saveErrorBody:
      'Tus datos siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
    deleteErrorTitle: 'No se ha podido borrar la actividad',
    deleteErrorKept: 'La actividad sigue guardada.',
    deleteErrorBody:
      'La actividad sigue guardada. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
  },
  editTrip: {
    title: 'Editar viaje',
    documentTitle: (name: string) => `Editar «${name}»`,
    intro: (name: string) => `Cambia lo que necesites de «${name}».`,
    submit: 'Guardar cambios',
    saving: 'Guardando…',
    cancel: 'Cancelar',
    movedOnDay: (count: number, day: string) =>
      count === 1
        ? `1 actividad del ${day} pasará a Ideas.`
        : `${String(count)} actividades del ${day} pasarán a Ideas.`,
    movedAll: (count: number) =>
      count === 1
        ? 'La actividad pasará a Ideas.'
        : `Las ${String(count)} actividades pasarán a Ideas.`,
    keepData: (count: number) =>
      count === 1 ? 'Conserva todos sus datos.' : 'Conservan todos sus datos.',
    currencyNotConverted: 'Los importes guardados no se convierten: solo cambia la moneda.',
    costsOverflow:
      'Con esta moneda, algún importe sería demasiado grande para guardarlo. Elige otra moneda o revisa los importes.',
    costsRounded:
      'La nueva moneda no tiene decimales, así que los importes con céntimos se redondean.',
    stayLabel: (name: string, range: string) => `«${name}» (${range})`,
    staysOutside: (list: string, count: number, from: string, to: string) =>
      `${list} ${count === 1 ? 'queda' : 'quedan'} fuera de las nuevas fechas. ${count === 1 ? 'Ajústala o bórrala' : 'Ajústalas o bórralas'} en el viaje, o elige unas fechas que incluyan del ${from} al ${to}.`,
    staysNeedDates: (count: number) =>
      count === 1
        ? 'Este viaje tiene 1 estancia y necesita fechas. Bórrala en el viaje o mantén unas fechas que la incluyan.'
        : `Este viaje tiene ${String(count)} estancias y necesitan fechas. Bórralas en el viaje o mantén unas fechas que las incluyan.`,
    restoreDates: 'Volver a las fechas actuales',
    saveErrorTitle: 'No se han podido guardar los cambios',
    saveErrorBody:
      'Tus cambios siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
    saveErrorKept: 'Tus cambios siguen en el formulario.',
    goneTitle: 'Este viaje ya no existe',
    goneBody: 'Se ha borrado en otro dispositivo o pestaña. No hemos guardado tus cambios.',
    goToTrips: 'Ir a Mis viajes',
    staleTitle: 'Este viaje ha cambiado en otro dispositivo o pestaña',
    staleBody:
      'No hemos guardado tus cambios para no pisar los que se hicieron allí. Recarga el viaje para ver la versión actual y vuelve a hacerlos.',
    reload: 'Recargar el viaje',
    deleteTitle: 'Borrar viaje',
    deleteBody: 'Se borra el viaje con todo lo que contiene.',
    deleteOpen: 'Borrar viaje…',
  },
  deleteTrip: {
    title: (name: string) => `¿Borrar «${name}»?`,
    counts: {
      activities: (n: number) => (n === 1 ? '1 actividad' : `${String(n)} actividades`),
      stays: (n: number) => (n === 1 ? '1 estancia' : `${String(n)} estancias`),
      ideas: (n: number) => (n === 1 ? '1 idea' : `${String(n)} ideas`),
      notes: (n: number) => (n === 1 ? '1 nota' : `${String(n)} notas`),
      contacts: (n: number) => (n === 1 ? '1 contacto' : `${String(n)} contactos`),
      checklist: (n: number) => (n === 1 ? '1 tarea' : `${String(n)} tareas`),
    },
    summary: (list: string, total: number) =>
      `${total === 1 ? 'Se borrará' : 'Se borrarán'} ${list}.`,
    empty: 'El viaje no tiene actividades, estancias ni ideas.',
    note: 'Podrás deshacerlo durante 10 segundos.',
    noteNoLimit: 'Podrás deshacerlo hasta que cierres el aviso.',
    noTimeLimit: 'Sin límite de tiempo para deshacer',
    noTimeLimitHelp:
      'Solo hay un «Deshacer» a la vez: si borras otro viaje o recargas la página, este ya no se podrá recuperar.',
    cancel: 'Cancelar',
    confirm: 'Borrar viaje',
    deleting: 'Borrando…',
    goneTitle: 'Este viaje ya no existe',
    goneBody: 'Se ha borrado en otro dispositivo o pestaña.',
    goToTrips: 'Ir a Mis viajes',
    staleTitle: 'El viaje ha cambiado en otro dispositivo o pestaña',
    staleBody:
      'No lo hemos borrado. Recarga el viaje para ver la versión actual antes de borrarlo.',
    reload: 'Recargar el viaje',
    errorTitle: 'No se ha podido borrar el viaje',
    errorBody:
      'El viaje sigue guardado. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
    errorKept: 'El viaje sigue guardado.',
  },
  undoDelete: {
    deleted: (name: string) => `Has borrado «${name}».`,
    undo: 'Deshacer',
    undoing: 'Deshaciendo…',
    restored: (name: string) => `Viaje restaurado: «${name}».`,
    restoreErrorTitle: (name: string) => `No se ha podido restaurar «${name}».`,
    restoreErrorBody: 'Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
    retry: 'Volver a intentarlo',
    close: 'Cerrar',
  },
  notFound: {
    title: 'Página no encontrada',
    body: 'Esta dirección no corresponde a ninguna página de la aplicación.',
  },
  loadError: {
    title: 'No se han podido cargar tus viajes',
    body: 'No hemos cambiado nada de lo que tenías guardado. Recarga la página para intentarlo de nuevo.',
  },
  storage: {
    problems: {
      corruptData: {
        title: 'No podemos leer tus viajes guardados',
        body: 'Los datos guardados en este navegador están dañados y la aplicación no los entiende. No hemos cambiado nada. Puedes apartarlos y empezar de nuevo: no se borran.',
      },
      unsupportedVersion: {
        title: 'Tus viajes son de una versión más nueva',
        body: 'Se guardaron con una versión más reciente de Travel Planner. No hemos cambiado nada. Recarga la página para usar la última versión.',
      },
      unavailable: {
        title: 'El navegador no deja leer tus viajes',
        body: 'Puede pasar en una ventana privada o si los datos de sitios están bloqueados. No hemos cambiado nada. Permite que esta web guarde datos y recarga la página.',
      },
    },
    reset: {
      open: 'Empezar de nuevo…',
      title: '¿Empezar de nuevo?',
      body: 'Apartaremos los datos dañados en este navegador, sin borrarlos, y Mis viajes empezará vacío. Los viajes que no se podían leer no aparecerán.',
      cancel: 'Cancelar',
      confirm: 'Empezar de nuevo',
      busy: 'Apartando los datos…',
      done: 'Hemos apartado los datos dañados en este navegador. Mis viajes empieza vacío.',
      errorTitle: 'No se han podido apartar los datos',
      errorKept: 'No hemos cambiado nada.',
      errorBody:
        'No hemos cambiado nada. Vuelve a intentarlo y, si sigue fallando, recarga la página.',
    },
    writeFailure: {
      full: 'El almacenamiento de este navegador está lleno. Libera espacio en este navegador y vuelve a intentarlo.',
      blocked:
        'El navegador no deja guardar datos de esta web, algo habitual en ventanas privadas o con los datos de sitios bloqueados. Permítelo y vuelve a intentarlo.',
      unreadable:
        'Los datos guardados no se pueden leer, así que no hemos escrito nada encima. Ve a Mis viajes para ver qué ha pasado y cómo recuperarlos.',
      newerHere:
        'Tus viajes se guardaron con una versión más reciente de Travel Planner, así que no hemos escrito nada encima y no podemos restaurar este viaje aquí. Recarga la página para usar la última versión.',
      unreadableHere:
        'Los datos guardados no se pueden leer, así que no hemos escrito nada encima. Recupéralos con el aviso de Mis viajes y vuelve a intentarlo. No recargues la página: perderías el viaje borrado.',
    },
  },
  backup: {
    exportOne: 'Exportar copia',
    exportAll: 'Exportar todo',
    exported: 'Copia descargada',
    nothingToExport: 'No hay viajes que exportar.',
    exportFailedTitle: 'No se ha podido exportar la copia',
    exportFailed: 'Vuelve a intentarlo. Si el viaje ya no existe, vuelve a Mis viajes.',
    lastBackup: (days: number | null) =>
      days === null
        ? 'Aún no has hecho ninguna copia'
        : days === 0
          ? 'Última copia: hoy'
          : days === 1
            ? 'Última copia: ayer'
            : `Última copia: hace ${String(days)} días`,
    importOpen: 'Importar copia',
    importEmpty: 'Importar una copia',
    dialogTitle: 'Importar copia',
    summary: (counts: { trips: number; activities: number; ideas: number; stays: number }) =>
      [
        counts.trips === 1 ? '1 viaje' : `${String(counts.trips)} viajes`,
        counts.activities === 0
          ? null
          : counts.activities === 1
            ? '1 actividad'
            : `${String(counts.activities)} actividades`,
        counts.ideas === 0 ? null : counts.ideas === 1 ? '1 idea' : `${String(counts.ideas)} ideas`,
        counts.stays === 0
          ? null
          : counts.stays === 1
            ? '1 estancia'
            : `${String(counts.stays)} estancias`,
      ]
        .filter((part) => part !== null)
        .join(' · '),
    asCopy: 'Importar como copia',
    copyName: (name: string) => `${name} (copia)`,
    replace: 'Reemplazar el actual',
    replaceWarning: (name: string) => `Se perderán los datos actuales de «${name}» en tu cuenta.`,
    confirm: 'Importar',
    cancel: 'Cancelar',
    imported: (count: number) =>
      count === 1 ? '1 viaje importado' : `${String(count)} viajes importados`,
    conflict: 'Algún viaje ha cambiado mientras tanto. Cierra y vuelve a importar la copia.',
    notABackup: 'Este archivo no es una copia de Travel Planner.',
    newerVersion:
      'Esta copia es de una versión más nueva de Travel Planner. Actualiza la app para importarla.',
    invalid: 'La copia tiene datos que no son válidos.',
    invalidTrip: (name: string) => `Revisa el viaje «${name}».`,
    empty: 'Esta copia no contiene viajes.',
    tooLarge: 'Este archivo es demasiado grande para ser una copia de Travel Planner.',
  },
  sync: {
    offlineCopy: (time: string) =>
      `Sin conexión. Estás viendo la copia de tus viajes del ${time}: puedes consultarla, pero no guardar cambios. Los enlaces y mapas necesitan conexión.`,
    needsConnection: {
      title: 'Necesitas conexión para ver tus viajes',
      body: 'Este dispositivo aún no tiene una copia de tus viajes. Ábrelos una vez con conexión y después podrás consultarlos sin ella.',
    },
    sessionExpired:
      'Tu sesión ha caducado: no podemos cargar ni guardar tus viajes. Copia antes lo que estés editando y vuelve a iniciar sesión.',
    sessionExpiredProblem: {
      title: 'Tu sesión ha caducado',
      body: 'Vuelve a iniciar sesión para ver tus viajes. No hemos cambiado nada.',
    },
    writeFailure: {
      offline:
        'Sin conexión no se pueden guardar cambios. Vuelve a intentarlo cuando tengas conexión.',
      'session-expired':
        'Tu sesión ha caducado y no hemos guardado nada. Copia lo que quieras conservar y vuelve a iniciar sesión.',
      server: 'Tu cuenta no ha podido guardarlo. Vuelve a intentarlo en un momento.',
      outdated:
        'Esta versión de Travel Planner ya no puede guardar en tu cuenta. No hemos guardado nada: copia lo que quieras conservar y actualiza la app con «Actualizar» o recargando la página.',
    },
    import: {
      notice: (n: number) =>
        n === 1
          ? '1 viaje guardado solo en este dispositivo'
          : `${String(n)} viajes guardados solo en este dispositivo`,
      body: 'Añádelos a tu cuenta para verlos también en tus otros dispositivos. No se borran de este.',
      add: 'Añadir a mi cuenta',
      retry: 'Volver a intentarlo',
      adding: 'Añadiendo…',
      done: (n: number) =>
        n === 1 ? '1 viaje añadido a tu cuenta' : `${String(n)} viajes añadidos a tu cuenta`,
      failedTitle: 'No se han podido añadir los viajes',
      dialogTitle: 'Añadir a mi cuenta',
      confirm: 'Añadir',
      changed:
        'Algún viaje ha cambiado en tu cuenta mientras tanto. Revisa las opciones y vuelve a pulsar «Añadir».',
      /** After a failed attempt from the choices dialog: its saved plan is resent unchanged. */
      retrySameChoices: 'Al volver a intentarlo se enviarán las mismas opciones que elegiste.',
    },
  },
  backToTrips: 'Volver a Mis viajes',
} as const
