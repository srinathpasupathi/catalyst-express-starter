'use strict';

const MIN_TOKEN_LENGTH = 32;

// Reads every setting in one place. A wrong setting is a warning, not a crash: an app that
// exits at start never opens its port, and then you only see that it didn't start.
function readConfig(env) {
  const problems = [];
  const token = env.API_TOKEN || '';
  const usable = token.length >= MIN_TOKEN_LENGTH;
  if (!usable) problems.push(`API_TOKEN needs at least ${MIN_TOKEN_LENGTH} characters. Until then nobody can add or delete links.`);
  return { apiToken: usable ? token : null, siteTitle: env.SITE_TITLE || 'Team links', problems };
}

module.exports = { readConfig };
