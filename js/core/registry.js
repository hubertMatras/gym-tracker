/* Registries that each screen plugs into. This file imports nothing, so every module can add to it safely
   while the app is loading.

   How a screen hooks in:
     views.history = (id, extra) => ({ title, body, back?, right?, after? });   // route #/history/<id>/<extra>
     Object.assign(actions, { delW: (el, event) => {...} });                    // <button data-act="delW">
     Object.assign(fields, { rest: el => {...} });                              // <select data-field="rest">
     onRender(() => {...});                                                     // runs after every render */

/** Route name -> function returning { title, body (HTML), back? (hash), right? (HTML), after? (fn) } */
export const views = {};

/** data-act value -> click handler (element, event) */
export const actions = {};

/** data-field value -> input handler (element). Handlers save state themselves. */
export const fields = {};

/** Tab name -> function returning a number to show on that tab (0 = nothing) */
export const tabBadges = {};

const renderHooks = [];
export const onRender = fn => { renderHooks.push(fn); };
export const runRenderHooks = () => renderHooks.forEach(fn => fn());

const sheetCloseHooks = [];
export const onSheetClose = fn => { sheetCloseHooks.push(fn); };
export const runSheetCloseHooks = () => sheetCloseHooks.forEach(fn => fn());
