// Stub mínimo para ejecutar las pruebas en Node (el runtime real lo provee workerd).
export class DurableObject<Env = unknown> {
  constructor(
    protected ctx: unknown,
    protected env: Env,
  ) {}
}
