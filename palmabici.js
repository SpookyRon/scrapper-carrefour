const neo4j = require('neo4j-driver')

class Neo4jService {
  constructor() {
    this.driver = neo4j.driver(
      'neo4j://localhost:7687',
      neo4j.auth.basic('neo4j', 'password')
    )
  }

  calculateTripCost(bikeType, durationMinutes) {
    if (bikeType === 150) {
      if (durationMinutes <= 30) {
        return 0
      } else if (durationMinutes <= 120) {
        const extraMinutes = durationMinutes - 30
        const extra30minBlocks = Math.ceil(extraMinutes / 30)
        return extra30minBlocks * 0.50
      } else {
        const first120minCost = Math.ceil(90 / 30) * 0.50
        const extraMinutes = durationMinutes - 120
        const extraHours = Math.ceil(extraMinutes / 60)
        return first120minCost + (extraHours * 3)
      }
    } else if (bikeType === 143) {
      // Bici eléctrica
      if (durationMinutes <= 30) {
        return 0.35
      } else if (durationMinutes <= 60) {
        return 0.65
      } else if (durationMinutes <= 90) {
        return 1.00
      } else if (durationMinutes <= 120) {
        return 2.00
      } else {
        const baseCost = 2.00
        const extraMinutes = durationMinutes - 120
        const extraHours = Math.ceil(extraMinutes / 60)
        return baseCost + (extraHours * 7)
      }
    }
    
    return 0
  }

  async fetchBiciPalmaData() {
    const response = await fetch('https://maps.nextbike.net/maps/nextbike-official.json?city=789')
    const data = await response.json()
    return data
  }

  async processData() {
    const session = this.driver.session({ database: 'bicipalma' })

    try {
      const data = await this.fetchBiciPalmaData()
      const places = data.countries[0].cities[0].places
      const currentTimestamp = new Date().toISOString()

      await session.executeWrite(async tx => {
        for (const place of places) {
          await tx.run(
            `MERGE (s:Station {uid: $uid})
             SET s.name = $name,
                 s.lat = $lat,
                 s.lng = $lng,
                 s.bikes = $bikes,
                 s.bikes_available_to_rent = $bikes_available_to_rent,
                 s.bike_racks = $bike_racks,
                 s.free_racks = $free_racks,
                 s.updatedAt = datetime()`,
            {
              uid: place.uid,
              name: place.name,
              lat: place.lat,
              lng: place.lng,
              bikes: place.bikes,
              bikes_available_to_rent: place.bikes_available_to_rent,
              bike_racks: place.bike_racks,
              free_racks: place.free_racks
            }
          )

          if (place.bike_list && place.bike_list.length > 0) {
            for (const bike of place.bike_list) {
              const result = await tx.run(
                `MATCH (b:Bike {number: $number})
                 RETURN b.currentStation as previousStation, b.lastUpdate as previousUpdate`,
                { number: bike.number }
              )

              const previousStation = result.records.length > 0 
                ? result.records[0].get('previousStation') 
                : null
              const previousUpdate = result.records.length > 0 
                ? result.records[0].get('previousUpdate') 
                : null

              await tx.run(
                `MERGE (b:Bike {number: $number})
                 SET b.type = $type,
                     b.boardcomputer = $boardcomputer,
                     b.pedelec_battery = $pedelec_battery,
                     b.currentStation = $currentStation,
                     b.lastUpdate = $lastUpdate,
                     b.updatedAt = datetime()`,
                {
                  number: bike.number,
                  type: bike.bike_type,
                  boardcomputer: bike.boardcomputer,
                  pedelec_battery: bike.pedelec_battery,
                  currentStation: place.uid,
                  lastUpdate: currentTimestamp
                }
              )

              await tx.run(
                `MATCH (s:Station)-[r:HAS_BIKE]->(b:Bike {number: $number})
                 DELETE r`,
                { number: bike.number }
              )

              await tx.run(
                `MATCH (s:Station {uid: $stationUid}), (b:Bike {number: $bikeNumber})
                 MERGE (s)-[:HAS_BIKE]->(b)`,
                { stationUid: place.uid, bikeNumber: bike.number }
              )

              if (previousStation !== null && previousStation !== place.uid) {
                const previousTime = new Date(previousUpdate)
                const currentTime = new Date(currentTimestamp)
                const durationMinutes = Math.round((currentTime - previousTime) / 1000 / 60)

                const tripCost = this.calculateTripCost(bike.bike_type, durationMinutes)

                const travelId = `${bike.number}_${previousUpdate}_${currentTimestamp}`
                
                await tx.run(
                  `CREATE (t:Travel {id: $id})
                   SET t.duration = $duration,
                       t.startTime = $startTime,
                       t.endTime = $endTime,
                       t.cost = $cost,
                       t.createdAt = datetime()`,
                  {
                    id: travelId,
                    duration: durationMinutes,
                    startTime: previousUpdate,
                    endTime: currentTimestamp,
                    cost: tripCost
                  }
                )

                await tx.run(
                  `MATCH (b:Bike {number: $bikeNumber}), (t:Travel {id: $travelId})
                   MERGE (b)-[:MADE_TRIP]->(t)`,
                  { bikeNumber: bike.number, travelId: travelId }
                )

                await tx.run(
                  `MATCH (s:Station {uid: $stationUid}), (t:Travel {id: $travelId})
                   MERGE (t)-[:STARTED_AT]->(s)`,
                  { stationUid: previousStation, travelId: travelId }
                )

                await tx.run(
                  `MATCH (s:Station {uid: $stationUid}), (t:Travel {id: $travelId})
                   MERGE (t)-[:ENDED_AT]->(s)`,
                  { stationUid: place.uid, travelId: travelId }
                )

                console.log(`🚴 Viaje detectado: Bici ${bike.number} (tipo ${bike.bike_type}) de estación ${previousStation} a ${place.uid} - ${durationMinutes} min - ${tripCost.toFixed(2)}€`)
              }
            }
          }
        }
      })

      console.log(`✅ Actualización completada - ${places.length} estaciones procesadas`)
      
    } catch (error) {
      console.error('❌ Error en processData:', error)
      throw error
    } finally {
      await session.close()
    }
  }

  async start() {
    console.log('🚀 Iniciando servicio BiciPalma...')
    
    await this.processData()
    
    setInterval(async () => {
      await this.processData()
    }, 60000)
    
    console.log('⏰ Servicio configurado para ejecutarse cada minuto')
  }

  async close() {
    await this.driver.close()
  }
}

;(async () => {
  const neo4jService = new Neo4jService()
  try {
    await neo4jService.start()
  } catch (err) {
    console.error('Error:', err)
    await neo4jService.close()
    process.exit(1)
  }
})()