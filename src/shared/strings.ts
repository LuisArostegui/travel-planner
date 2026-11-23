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
    emptyTitle: 'Aún no tienes viajes',
    emptyBody: 'Crea tu primer viaje con solo un destino. Las fechas pueden esperar.',
    tripsLabel: 'Tus viajes',
  },
  newTrip: {
    title: 'Nuevo viaje',
    comingSoon: 'Muy pronto podrás crear aquí tu viaje con un destino y, si quieres, sus fechas.',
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
