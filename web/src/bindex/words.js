// The same thing in Spanish and English (and its usual other names), for the words of offices, schools and homes:
// so "¿qué dice el contrato sobre las mascotas?" also finds "lease" and "pets" - even without any AI.
import { fold, stem } from "./text.js";
import { MORE } from "./lexicon.js";

const GROUPS = [
  "contrato contract agreement acuerdo convenio lease arrendamiento", "arrendamiento alquiler lease rent rental tenancy inquilino tenant arrendatario",
  "casero landlord propietario arrendador", "factura invoice bill facturas", "recibo receipt ticket justificante",
  "pago payment pay abono cobro", "importe amount cantidad suma sum total", "precio price fee coste cost costs cuesta cuestan vale valen tarifa rate cuota",
  "presupuesto budget quote quotation estimate oferta", "gasto expense expenditure spending", "impuesto tax iva vat tributo hacienda",
  "vencimiento expiry expiration expires due caducidad vence", "renovacion renewal renew prorroga", "plazo deadline term period",
  "fecha date dia day", "firma firmar firmado firmada firmo signature signed sign signing", "seguro insurance cover coverage", "poliza policy",
  "siniestro claim parte accident accidente", "franquicia excess deductible", "mascota pet pets animal animales perro dog gato cat",
  "cliente client customer", "proveedor supplier vendor provider", "empresa company business firm sociedad", "empleado employee staff trabajador worker",
  "nomina payroll salary salario sueldo wage", "reunion meeting junta", "acta minutes", "acuerdos decisions agreed decisiones",
  "tarea task action accion pendiente pending", "proyecto project", "lanzamiento launch", "web website pagina sitio",
  "cancelacion cancellation termination rescision baja", "preaviso notice aviso avisar avisa notificar notify", "penalizacion penalty fine multa recargo",
  "fianza deposit deposito garantia guarantee warranty", "mantenimiento maintenance service revision servicing",
  "reparacion repair averia fault breakdown", "reforma fit-out fitout refurbishment renovation works obras remodelacion acondicionamiento", "caldera boiler calefaccion heating", "coche car vehiculo vehicle auto",
  "casa house home hogar vivienda dwelling piso flat apartment apartamento", "oficina office despacho", "limpieza cleaning", "suministros supplies material",
  "horario hours schedule opening", "direccion address domicilio", "telefono phone telephone movil mobile", "correo email mail e-mail",
  "alumno student estudiante", "profesor teacher lecturer docente", "clase lecture class leccion", "tesis thesis dissertation",
  "capitulo chapter", "bibliografia references bibliography referencias", "investigacion research estudio study",
  "resultados results findings conclusiones conclusions", "estadistica statistics", "economia economics", "teletrabajo remote telework",
  "productividad productivity", "archivo archive file", "digital digitales", "obligacion obligation duty responsabilidad responsibility",
  "derecho right rights", "clausula clause condicion condition terms", "duracion duration length", "inicio start beginning comienzo",
  "fin end final termina terminar acaba ends expira expires expiry vence caduca", "mensual monthly mes month", "anual annual yearly year", "semanal weekly semana week",
  "persona person people gente", "nuevo nueva nuevos nuevas new", "informe report memoria", "responsable owner encargado who", "venta ventas sale sales sold vendido facturacion turnover", "region zona area territorio territory", "producto product articulo item", "inquilino tenant arrendatario", "propietario owner dueno titular", "garantia warranty guarantee", "inspeccion inspection revision", "incendio fire incendios", "seguridad safety security", "aparcamiento parking garaje garage", "permiso permit licencia licence license", "renta rent alquiler mensualidad", "junta board consejo directiva", "decision decisiones decision decisions acuerdo", "mudanza move traslado relocation", "limpieza cleaning", "calefaccion heating", "refrigeracion cooling aire acondicionado", "mantenimiento maintenance upkeep", "nombre name", "numero number referencia reference",
];
const MAP = new Map();
for (const g of [...GROUPS, ...MORE]) {
  const ws = g.split(" ");
  for (const w of ws) { const k = stem(fold(w)); MAP.set(k, [...new Set([...(MAP.get(k) || []), ...ws.filter(x => stem(fold(x)) !== k)])]); }
}

// the other names of the words of a text (as words: the index stems them), not the words themselves
export function otherNames(text) {
  const out = new Set();
  for (const raw of fold(text).split(/[^\p{L}\p{N}]+/u)) {
    const s = stem(raw);
    for (const x of MAP.get(s) || []) out.add(x);
  }
  return [...out];
}
