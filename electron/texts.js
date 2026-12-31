'use strict';
// The few texts the main process shows itself, in the language of the computer:
// the analyst's choice is known to the page only, which often has gone or is
// not there yet.
const TEXTS = {
  en: { crashed: 'Furgaris stopped working', reload: 'Reload', closeApp: 'Close Furgaris',
    crashedDetail: 'Your cases are kept in the case database. Only changes of the last seconds may be missing.',
    notStarted: 'Furgaris could not start. Try again, or restart the computer.',
    capture: 'Capture', whichScreen: 'Which screen do you want to capture?', screen: 'Screen', cancel: 'Cancel' },
  es: { crashed: 'Furgaris ha dejado de funcionar', reload: 'Volver a cargar', closeApp: 'Cerrar Furgaris',
    crashedDetail: 'Tus casos están guardados en la base de datos. Solo pueden faltar cambios de los últimos segundos.',
    notStarted: 'Furgaris no se ha podido iniciar. Vuelve a intentarlo o reinicia el ordenador.',
    capture: 'Capturar', whichScreen: '¿Qué pantalla quieres capturar?', screen: 'Pantalla', cancel: 'Cancelar' },
  ca: { crashed: 'Furgaris ha deixat de funcionar', reload: 'Torna a carregar', closeApp: 'Tanca Furgaris',
    crashedDetail: 'Els teus casos estan desats a la base de dades. Només hi poden faltar canvis dels últims segons.',
    notStarted: 'Furgaris no s’ha pogut iniciar. Torna-ho a provar o reinicia l’ordinador.',
    capture: 'Captura', whichScreen: 'Quina pantalla vols capturar?', screen: 'Pantalla', cancel: 'Cancel·la' },
};

// locale: as app.getLocale() gives it ('ca-ES').
const textsFor = locale => TEXTS[String(locale).slice(0, 2).toLowerCase()] || TEXTS.en;

module.exports = { textsFor };
