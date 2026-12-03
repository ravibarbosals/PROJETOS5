import 'leaflet/dist/leaflet.css'
import { CircleMarker, GeoJSON, MapContainer, TileLayer, Tooltip } from 'react-leaflet'
import { formatarNumero } from '@/lib/format'
import {
  corDaChuva,
  corDoAlerta,
  corDoRisco,
  enquadramento,
  rotuloDaChuva,
  rotuloDaPrioridade,
  rotuloDoRisco,
} from '@/modules/mapa/camadas'
import type { AreaRisco, CamadaDistrito, DistritoMapa } from '@/modules/mapa/types'

interface MapaLeafletProps {
  distritos: DistritoMapa[]
  areas: AreaRisco[]
  camada: CamadaDistrito
  mostrarAreas: boolean
}

const CENTRO_DO_RECIFE: [number, number] = [-8.05, -34.92]

// DEC-038, DEC-048: fundo do OpenStreetMap, os Distritos Sanitários pelo limite
// oficial e os pontos da Defesa Civil por cima.
export function MapaLeaflet({ distritos, areas, camada, mostrarAreas }: MapaLeafletProps) {
  // Abre enquadrado nos distritos; sem limite gravado, no centro do Recife
  const limites = enquadramento(distritos)
  const visao = limites
    ? { bounds: limites, boundsOptions: { padding: [12, 12] as [number, number] } }
    : { center: CENTRO_DO_RECIFE, zoom: 11 }

  return (
    <MapContainer {...visao} className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {distritos.map((distrito) =>
        distrito.limite ? (
          // O GeoJSON do react-leaflet não refaz o estilo sozinho: a chave
          // com a camada recria a forma quando ela muda
          <GeoJSON
            key={`${distrito.numero}-${camada}`}
            data={distrito.limite}
            // Área prioritária (RN-017, REQ-003 #2): contorno grosso
            style={{
              color: '#1e293b',
              weight: distrito.prioridade === null ? 1.5 : 4,
              fillOpacity: 0.45,
              fillColor:
                camada === 'alerta'
                  ? corDoAlerta(distrito.alerta_nivel)
                  : corDaChuva(distrito.chuva_24h_mm),
            }}
          >
            <Tooltip sticky>
              <strong>{distrito.nome}</strong>
              <br />
              População: {distrito.populacao === null ? '—' : formatarNumero(distrito.populacao)}
              <br />
              Chuva 24 h: {rotuloDaChuva(distrito)}
              <br />
              Alerta: {distrito.alerta_nivel ?? 'nenhum ativo'}
              {distrito.prioridade !== null && (
                <>
                  <br />
                  Área prioritária: {rotuloDaPrioridade(distrito.prioridade)}
                </>
              )}
            </Tooltip>
          </GeoJSON>
        ) : null,
      )}
      {mostrarAreas &&
        areas.map((area) => (
          <CircleMarker
            key={area.id}
            center={[area.latitude, area.longitude]}
            radius={5}
            pathOptions={{
              color: '#ffffff',
              weight: 1,
              fillColor: corDoRisco(area.nivel),
              fillOpacity: 0.9,
            }}
          >
            <Tooltip>
              <strong>{rotuloDoRisco(area.nivel)}</strong> · {area.localidade}
              <br />
              {area.endereco} ({area.bairro})
              <br />
              {area.descricao}
            </Tooltip>
          </CircleMarker>
        ))}
    </MapContainer>
  )
}
