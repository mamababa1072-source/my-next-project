// Netlify Function entry: wraps the ELU_XEE STORE Express API + SPA server.
import serverless from 'serverless-http';
import app from '../../server/index.js';

export const handler = serverless(app, {
  binary: ['image/*', 'font/*', 'application/octet-stream'],
});
