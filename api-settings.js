function isLocalEndpoint(baseUrl, provider) {
  if (provider === 'ollama') return true;
  try {
    const { hostname } = new URL(baseUrl);
    return ['localhost', '127.0.0.1', '[::1]'].includes(hostname) || hostname.endsWith('.local');
  } catch {
    return false;
  }
}

function isReasoningModel(model) {
  return /reasoner|^o[134](?:-|$)|thinking|r1\b/i.test(model);
}
