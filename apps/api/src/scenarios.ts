// Guiones de los escenarios de capacitación. Cada paso define qué debe hacer el aprendiz
// y qué elemento del rack 3D se resalta (target), para que la PWA y la IA compartan contexto.

export interface ScenarioStep {
  id: string;
  title: string;
  instruction: string;
  /** Elemento del rack 3D a resaltar, p. ej. "sw-core-01:port:7". */
  target?: string;
  /** Pista que la IA puede usar; no se muestra de entrada al aprendiz. */
  expertNote: string;
  /** Al completar este paso, el backend retira la falla del gemelo digital. */
  resolvesFault?: boolean;
}

export interface Scenario {
  id: string;
  title: string;
  summary: string;
  difficulty: 'básico' | 'intermedio' | 'avanzado';
  /** Falla que el backend inyecta en el gemelo digital al iniciar. */
  fault?: { type: string; deviceId: string; portId?: number };
  steps: ScenarioStep[];
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'port-down',
    title: 'Puerto caído en el switch de core',
    summary: 'Un usuario reporta que no tiene red. Diagnostica el enlace y restablece el servicio.',
    difficulty: 'básico',
    fault: { type: 'port_down', deviceId: 'sw-core-01', portId: 7 },
    steps: [
      {
        id: 'identify',
        title: 'Identificar la alarma',
        instruction: 'Revisa el panel de telemetría e identifica qué puerto reporta pérdida de enlace.',
        target: 'sw-core-01',
        expertNote: 'La alarma indica el puerto 7 sin enlace (link_down). El LED de ese puerto está apagado.',
      },
      {
        id: 'inspect',
        title: 'Inspeccionar el puerto',
        instruction: 'Ubica el puerto en el switch y verifica el estado del LED y del conector.',
        target: 'sw-core-01:port:7',
        expertNote: 'LED apagado = sin señal física. Revisar que el conector RJ45 esté bien insertado (clic de la pestaña).',
      },
      {
        id: 'trace',
        title: 'Seguir el cable al patch panel',
        instruction: 'Sigue el patch cord desde el puerto 7 hasta el patch panel y verifica ambos extremos.',
        target: 'pp-01:port:7',
        expertNote: 'Etiquetado coherente switch↔patch panel. Un patch cord dañado o suelto es la causa más común.',
      },
      {
        id: 'replace',
        resolvesFault: true,
        title: 'Reemplazar el patch cord',
        instruction: 'Reemplaza el patch cord por uno certificado de la misma categoría.',
        target: 'sw-core-01:port:7',
        expertNote: 'Usar cable Cat6 del largo adecuado; no forzar curvaturas. Etiquetar ambos extremos.',
      },
      {
        id: 'verify',
        title: 'Verificar el enlace',
        instruction: 'Confirma en la telemetría que el puerto volvió a estado "up" y que hay tráfico.',
        target: 'sw-core-01:port:7',
        expertNote: 'El LED debe encender en verde y la alarma debe desaparecer. Documentar el incidente.',
      },
    ],
  },
  {
    id: 'sfp-replacement',
    title: 'Reemplazo de transceptor SFP',
    summary: 'El enlace de fibra hacia el router de borde reporta pérdida de señal (RX LOS).',
    difficulty: 'intermedio',
    fault: { type: 'sfp_failure', deviceId: 'sw-core-01', portId: 25 },
    steps: [
      {
        id: 'identify',
        title: 'Identificar el enlace afectado',
        instruction: 'Identifica en la telemetría el puerto SFP con alarma RX LOS.',
        target: 'sw-core-01:port:25',
        expertNote: 'RX LOS = el transceptor no recibe luz. Puede ser el SFP, la fibra o el extremo remoto.',
      },
      {
        id: 'esd',
        title: 'Protección ESD',
        instruction: 'Colócate la pulsera antiestática conectada a tierra antes de manipular el módulo.',
        expertNote: 'La descarga electrostática puede dañar el SFP nuevo. Conectar la pulsera al punto de tierra del rack.',
      },
      {
        id: 'remove',
        title: 'Retirar fibra y SFP',
        instruction: 'Desconecta los conectores LC, tapa la fibra y extrae el SFP usando su palanca (bail latch).',
        target: 'sw-core-01:port:25',
        expertNote: 'Nunca mirar directamente al extremo de la fibra. Colocar tapas protectoras en los conectores.',
      },
      {
        id: 'insert',
        resolvesFault: true,
        title: 'Insertar el SFP nuevo',
        instruction: 'Inserta un SFP compatible (mismo tipo y longitud de onda), limpia los conectores LC y reconecta.',
        target: 'sw-core-01:port:25',
        expertNote: 'Verificar compatibilidad: 10G SR (850 nm, multimodo) en ambos extremos. Limpiar con lápiz limpiador.',
      },
      {
        id: 'verify',
        title: 'Verificar el enlace',
        instruction: 'Confirma que la alarma desaparece y que el enlace negocia a 10 Gbps.',
        target: 'sw-core-01:port:25',
        expertNote: 'Revisar niveles de potencia óptica (DOM) si el switch lo permite.',
      },
    ],
  },
  {
    id: 'overheat',
    title: 'Sobrecalentamiento del router de borde',
    summary: 'El router de borde reporta temperatura crítica. Encuentra la causa antes de que se apague.',
    difficulty: 'intermedio',
    fault: { type: 'fan_failure', deviceId: 'rt-edge-01' },
    steps: [
      {
        id: 'identify',
        title: 'Revisar alarmas',
        instruction: 'Revisa la temperatura y el estado de los ventiladores del router en la telemetría.',
        target: 'rt-edge-01',
        expertNote: 'Ventilador 1 en falla (0 RPM): la temperatura sube progresivamente.',
      },
      {
        id: 'airflow',
        title: 'Verificar flujo de aire',
        instruction: 'Verifica que las rejillas frontal y trasera no estén obstruidas y que el flujo sea frente→atrás.',
        target: 'rt-edge-01',
        expertNote: 'Pasillo frío/caliente: los equipos deben tomar aire del pasillo frío.',
      },
      {
        id: 'replace-fan',
        resolvesFault: true,
        title: 'Reemplazar el módulo de ventilador',
        instruction: 'Reemplaza el módulo de ventilador fallido (hot-swap) sin apagar el equipo.',
        target: 'rt-edge-01:fan:1',
        expertNote: 'Hacerlo en menos de 2 minutos para evitar el apagado por protección térmica.',
      },
      {
        id: 'verify',
        title: 'Verificar temperatura',
        instruction: 'Confirma que el ventilador gira y que la temperatura vuelve al rango normal (< 50 °C).',
        target: 'rt-edge-01',
        expertNote: 'Registrar el incidente y programar revisión preventiva de los demás ventiladores.',
      },
    ],
  },
];

export function getScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}
