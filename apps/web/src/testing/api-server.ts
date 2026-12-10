import { setupServer } from 'msw/node';

// The fake Next API. MSW takes each request of the web app before it goes to
// the network. A test adds its handlers with `apiServer.use`. The file
// `test-setup.ts` starts and stops the server.
export const apiServer = setupServer();
