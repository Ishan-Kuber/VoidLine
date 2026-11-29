import './style.css'
import { App } from './App.ts'

const app = new App(document.querySelector<HTMLDivElement>('#app')!)
app.start().catch((err) => {
  console.error('Failed to start Voidline', err)
  document.body.insertAdjacentHTML('beforeend', '<pre style="color:#ff5470;padding:1rem">Failed to start: ' + String(err) + '</pre>')
})
