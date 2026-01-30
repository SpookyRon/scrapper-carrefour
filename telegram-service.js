const TelegramBot = require('node-telegram-bot-api')
const { PassThrough } = require('stream')
const fs = require('fs')
const https = require('https')

class TelegramService {
  constructor (telegramToken, chatId = null) {
    this.token = telegramToken
    this.chatId = chatId
    this.bot = new TelegramBot(this.token, { polling: true })

    this.bot.on('message', async (msg) => {
      const chatId = this.chatId || msg.chat.id

      if (msg.text && msg.text.startsWith('/buscar')) {
        const query = msg.text.split(' ').slice(1).join(' ')
        await this.search(chatId, query)
      }

      if (msg.photo) {
        await this.analyzeImage(msg, chatId)
      }

      if (msg.voice) {
        await this.analyzeAudio(msg, chatId)
      }
    })
  }

  async search (chatId, query) {
    //logica de búsqueda 


    await this.sendMessage(chatId, responseMessage)
  }

  async sendAdminMessage (message) {
    try {
      await this.bot.sendMessage(this.chatId, message)
    } catch (error) {
      console.error('Error al enviar el mensaje:', error)
    }
  }

  async sendMessage (chatId, message) {
    try {
      await this.bot.sendMessage(chatId, message)
    } catch (error) {
      console.error('Error al enviar el mensaje:', error)
    }
  }

  async analyzeImage (message, chatId) {
    const fileId = message.photo[message.photo.length - 1].file_id
    try {
      const fileUrl = await this.bot.getFileLink(fileId)
      console.log(fileUrl)
    } catch (error) {
      console.error('Error al obtener la imagen:', error)
    }
  }

  async analyzeAudio (msg, chatId) {
    const fileId = msg.voice.file_id
    const fileUrl = await this.bot.getFileLink(fileId)
    const file = await this.downloadAudioAsStream(fileUrl)
  }

  async downloadAudioAsStream (url) {
    return new Promise((resolve, reject) => {
      const stream = new PassThrough()
      const filePath = './tempAudio.oga'
      const fileStream = fs.createWriteStream(filePath)

      https.get(url, (response) => {
        if (response.statusCode === 200) {
          response.pipe(stream)
          stream.pipe(fileStream)

          fileStream.on('finish', () => {
            fileStream.close()
            resolve(fileStream)
          })
        } else {
          console.log('ERROR')
          reject(new Error(`Error al descargar el audio: ${response.statusCode}`))
        }
      }).on('error', (err) => {
        reject(err)
      })
    })
  }
}

module.exports = TelegramService