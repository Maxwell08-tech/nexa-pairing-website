import { chrome } from './site.js';
const path = location.pathname.replace(/index\.html$/, '');
chrome(path);
