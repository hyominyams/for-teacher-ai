function secureHost(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.hostname : '';
  } catch {
    return '';
  }
}

function isNeisUrl(value) {
  const host = secureHost(value);
  return host === 'neis.go.kr' || host.endsWith('.neis.go.kr');
}

function isPortalUrl(value) {
  const host = secureHost(value);
  return isNeisUrl(value) || host === 'eduptl.kr' || host.endsWith('.eduptl.kr');
}

module.exports = { isNeisUrl, isPortalUrl };
