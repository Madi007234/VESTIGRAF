const key = process.env.EVIDENCE_GATEWAY_TOKEN
if (!key || process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_CHAT_ID) {
  throw Error('Node-RED needs only the gateway token, not Telegram credentials.')
}

module.exports = {
  uiHost: '127.0.0.1',
  httpAdminRoot: false,
  httpNodeRoot: false,
  disableEditor: true,
  flowFile: '/opt/vestigraf/flows.json',
  externalModules: {autoInstall: false},
  functionGlobalContext: {
    post: async (stage, body) => {
      if (!['poll', 'search', 'reply'].includes(stage)) throw Error('Unknown gateway stage.')
      const response = await fetch('http://gateway:3098/' + stage, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(60_000),
        headers: {authorization: 'Bearer ' + key, 'content-type': 'application/json'},
        body: JSON.stringify(body)
      })
      if (!response.ok) throw Error('Gateway rejected the request.')
      return response.json()
    }
  }
}
