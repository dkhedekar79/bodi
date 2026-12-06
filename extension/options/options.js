// Settings live in the app (Settings and Rules). Chrome's "Extension options" link still opens this page.
location.replace(chrome.runtime.getURL('app/app.html#settings'));
