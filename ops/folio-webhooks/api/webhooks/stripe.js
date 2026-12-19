import { getVercelOidcToken } from '@vercel/oidc';
import { receive } from '../../receive.js';

const handler = {
  fetch(request) {
    return receive('stripe', request, process.env, getVercelOidcToken);
  },
};

export default handler;
