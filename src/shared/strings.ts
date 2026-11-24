/**
 * Spanish interface copy. Every user-facing string lives here so the UI can be
 * translated later without touching components (decision D-27).
 */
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
  home: {
    title: 'Mis viajes',
    intro: 'Organiza cada viaje día a día, como una ruta.',
    loading: 'Cargando tus viajes…',
    emptyTitle: 'Tu primera ruta empieza aquí',
    emptyBody:
      'Crea un viaje con su destino. Las fechas pueden esperar: mientras tanto, guarda ideas.',
    storageNote: 'Tus viajes se guardan en este navegador.',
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
  },
  trip: {
    loading: 'Cargando el viaje…',
    notFoundTitle: 'No encontramos este viaje',
    notFoundBody: 'Puede que se haya borrado o que el enlace no sea correcto.',
    loadErrorTitle: 'No se ha podido cargar el viaje',
    undated: 'Sin fechas',
    dayCount: (count: number) => (count === 1 ? '1 día' : `${String(count)} días`),
  },
  notFound: {
    title: 'Página no encontrada',
    body: 'Esta dirección no corresponde a ninguna página de la aplicación.',
  },
  loadError: {
    title: 'No se han podido cargar tus viajes',
    body: 'No hemos cambiado nada de lo que tenías guardado. Recarga la página para intentarlo de nuevo.',
  },
  backToTrips: 'Volver a Mis viajes',
} as const
