// Shared by the header switch and the script in the root layout. Not a client module, so the server layout can read the string.
export const THEME_STORAGE_KEY = "lv-theme";

/** Runs before the page paints so there is no white flash in dark mode. Marketing and legal pages stay light. */
export const THEME_BOOT_SCRIPT = `(function(){try{var p=location.pathname,s=localStorage.getItem("${THEME_STORAGE_KEY}"),t=s==="light"||s==="dark"?s:"auto",d=t==="dark"||(t==="auto"&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(p==="/"||p==="/terms"||p==="/privacy"||p==="/access-requested"||p.indexOf("/p/")===0)d=false;var r=document.documentElement;r.dataset.theme=d?"dark":"light";r.dataset.themePref=t;}catch(e){}})();`;
