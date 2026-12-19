import { register } from './match.js'
self.onmessage = ({ data }) => {
  try {
    self.postMessage(register(data))
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
