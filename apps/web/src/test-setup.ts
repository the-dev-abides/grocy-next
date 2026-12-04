import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// The API slice sends each call to a relative path on the same origin. Node
// `Request` cannot parse a relative path, because Node has no page origin. This
// class resolves a relative path against the jsdom origin, so each call reaches
// MSW. The web tests run on jsdom, which sets the origin.
class OriginRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(
      typeof input === 'string' && input.startsWith('/')
        ? new URL(input, location.origin)
        : input,
      init,
    );
  }
}

vi.stubGlobal('Request', OriginRequest);
