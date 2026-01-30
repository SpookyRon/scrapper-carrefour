const neo4j = require('neo4j-driver')

class Neo4jService {
  constructor() {
    this.driver = neo4j.driver(
      'neo4j://localhost:7687',
      neo4j.auth.basic('neo4j', 'password')
    )
  }

  async start() {
    const session = this.driver.session({ database: 'products' })

    try {
      await session.executeWrite(async tx => {
        await tx.run(
          `MERGE (v:Viewer {id: $id})
           SET v.name = $name,
               v.email = $email,
               v.updatedAt = datetime()`,
          { id: '1', name: 'Carlos Seda', email: 'carlos.seda@example.com' }
        )

        await tx.run(
          `MERGE (v:Viewer {id: $id})
           SET v.name = $name,
               v.email = $email,
               v.updatedAt = datetime()`,
          { id: '2', name: 'Eric Ayala', email: 'eric.ayala@example.com' }
        )

        await tx.run(
          `MERGE (f:Film {id: $id})
          SET f.name = $name,
              f.releaseDate = $releaseDate,
              f.genre = $genre,
              f.updatedAt = datetime()`,
          { id: '1', name: 'El rey leon', releaseDate: '2022-01-01', genre: "Disney" }
        )

        await tx.run(
          `MERGE (f:Film {id: $id})
          SET f.name = $name,
              f.releaseDate = $releaseDate,
              f.genre = $genre,
              f.updatedAt = datetime()`,
          { id: '2', name: 'La sirenita', releaseDate: '2022-01-01', genre: "Disney" }
        )

        await tx.run(
          `MERGE (f:Film {id: $id})
          SET f.name = $name,
              f.releaseDate = $releaseDate,
              f.genre = $genre,
              f.updatedAt = datetime()`,
          { id: '3', name: 'Apocalypse Now', releaseDate: '2022-01-01', genre: "Drama" }
        )

        await tx.run(
          `MATCH (viewer:Viewer {id: $viewerId}), (film:Film {id: $filmId})
          MERGE (viewer)-[watched:WATCHED]->(film)
          SET watched.lastWatchedAt = datetime(),
              watched.quantity = coalesce(watched.quantity, 0) + 1`,
          { viewerId: '1', filmId: '1' }
        )

        await tx.run(
          `MATCH (viewer:Viewer {id: $viewerId}), (film:Film {id: $filmId})
          MERGE (viewer)-[watched:WATCHED]->(film)
          SET watched.lastWatchedAt = datetime(),
              watched.quantity = coalesce(watched.quantity, 0) + 1`,
          { viewerId: '1', filmId: '2' }
        )

        await tx.run(
          `MATCH (viewer:Viewer {id: $viewerId}), (film:Film {id: $filmId})
          MERGE (viewer)-[watched:WATCHED]->(film)
          SET watched.lastWatchedAt = datetime(),
              watched.quantity = coalesce(watched.quantity, 0) + 1`,
          { viewerId: '1', filmId: '3' }
        )

        await tx.run(
          `MATCH (viewer:Viewer {id: $viewerId}), (film:Film {id: $filmId})
          MERGE (viewer)-[watched:WATCHED]->(film)
          SET watched.lastWatchedAt = datetime(),
              watched.quantity = coalesce(watched.quantity, 0) + 1`,
          { viewerId: '2', filmId: '1' }
        )

        await tx.run(
          `MATCH (viewer:Viewer {id: $viewerId}), (film:Film {id: $filmId})
          MERGE (viewer)-[watched:WATCHED]->(film)
          SET watched.lastWatchedAt = datetime(),
              watched.quantity = coalesce(watched.quantity, 0) + 1`,
          { viewerId: '2', filmId: '3' }
        )
      })
    } finally {
      await session.close()
    }
  }

  async close() {
    await this.driver.close()
  }
}

;(async () => {
  const neo4jService = new Neo4jService()
  try {
    await neo4jService.start()
    console.log('OK')
  } catch (err) {
    console.error('Error:', err)
  } finally {
    await neo4jService.close() // evita que el proceso quede abierto
  }
})()