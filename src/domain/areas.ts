/**
 * Areas (localities) of the cities where KDC+ has most doctors, with approximate centre points.
 * The patient picks one at registration; its point lets the directory list the closest doctors
 * first and show how far each is. A city not listed here (or an area typed as "Other area")
 * is still matched by name against the doctor's locality.
 */

type Point = readonly [lat: number, lng: number]

export const CITY_AREAS: Record<string, Record<string, Point>> = {
  Hyderabad: {
    Abids: [17.392, 78.476], Alwal: [17.501, 78.513], Ameerpet: [17.4375, 78.4483], Attapur: [17.371, 78.428], Bachupally: [17.544, 78.382],
    'Banjara Hills': [17.4126, 78.4482], Begumpet: [17.4447, 78.4664], Bowenpally: [17.47, 78.48], Chandanagar: [17.493, 78.327], Charminar: [17.3616, 78.4747],
    Dilsukhnagar: [17.3688, 78.5247], ECIL: [17.4706, 78.5703], 'Financial District': [17.414, 78.342], Gachibowli: [17.4401, 78.3489], Habsiguda: [17.419, 78.543],
    Himayatnagar: [17.401, 78.487], 'Hitech City': [17.4435, 78.3772], 'Jubilee Hills': [17.4326, 78.4071], Khairatabad: [17.4115, 78.461], Kokapet: [17.394, 78.337],
    Kompally: [17.536, 78.487], Kondapur: [17.4622, 78.3568], Koti: [17.385, 78.486], Kukatpally: [17.4849, 78.4138], 'LB Nagar': [17.3457, 78.5522],
    Madhapur: [17.4483, 78.3915], Malakpet: [17.373, 78.501], Manikonda: [17.4027, 78.3866], Mehdipatnam: [17.395, 78.439], Miyapur: [17.4968, 78.3614],
    Narsingi: [17.388, 78.353], Nizampet: [17.5157, 78.3846], Panjagutta: [17.4265, 78.451], Sanathnagar: [17.456, 78.443], Secunderabad: [17.4399, 78.4983],
    Shamshabad: [17.246, 78.43], Somajiguda: [17.4239, 78.4593], Tarnaka: [17.428, 78.539], Tolichowki: [17.3966, 78.4144], Uppal: [17.4058, 78.5591],
  },
  Secunderabad: {
    Bowenpally: [17.47, 78.48], Malkajgiri: [17.453, 78.528], Marredpally: [17.444, 78.511], Paradise: [17.443, 78.486], Sainikpuri: [17.492, 78.553],
    Tarnaka: [17.428, 78.539], Trimulgherry: [17.471, 78.507],
  },
  Warangal: { Hanamkonda: [17.999, 79.56], Kazipet: [17.975, 79.5], Subedari: [18.003, 79.565], 'Warangal Chowrasta': [17.969, 79.594] },
  Vijayawada: {
    'Benz Circle': [16.499, 80.656], Bhavanipuram: [16.531, 80.597], Governorpet: [16.511, 80.629], Gunadala: [16.526, 80.665], Labbipet: [16.503, 80.641],
    Moghalrajpuram: [16.508, 80.646], Patamata: [16.493, 80.667],
  },
  Visakhapatnam: {
    'Dwaraka Nagar': [17.728, 83.306], Gajuwaka: [17.69, 83.21], Maddilapalem: [17.738, 83.322], Madhurawada: [17.81, 83.37], 'MVP Colony': [17.741, 83.336],
    Rushikonda: [17.782, 83.385], Seethammadhara: [17.74, 83.31], Siripuram: [17.72, 83.317],
  },
  Bengaluru: {
    Banashankari: [12.9255, 77.5468], Basavanagudi: [12.9422, 77.576], Bellandur: [12.926, 77.6762], 'BTM Layout': [12.9166, 77.6101], 'Electronic City': [12.8452, 77.6602],
    Hebbal: [13.0358, 77.597], Hennur: [13.035, 77.64], 'HSR Layout': [12.9116, 77.6474], Indiranagar: [12.9784, 77.6408], Jayanagar: [12.925, 77.5938],
    'JP Nagar': [12.9063, 77.5857], Koramangala: [12.9352, 77.6245], 'KR Puram': [13.007, 77.695], Malleshwaram: [13.0035, 77.571], Marathahalli: [12.9569, 77.7011],
    'MG Road': [12.975, 77.606], Rajajinagar: [12.991, 77.552], 'RT Nagar': [13.021, 77.595], 'Sarjapur Road': [12.91, 77.687], Ulsoor: [12.981, 77.62],
    Vijayanagar: [12.971, 77.537], Whitefield: [12.9698, 77.75], Yelahanka: [13.1007, 77.5963], Yeshwanthpur: [13.028, 77.54],
  },
  Chennai: {
    Adyar: [13.0012, 80.2565], Ambattur: [13.1143, 80.1548], 'Anna Nagar': [13.085, 80.2101], 'Besant Nagar': [12.999, 80.266], Chromepet: [12.9516, 80.1462],
    Egmore: [13.0732, 80.2609], Guindy: [13.0067, 80.2206], Kodambakkam: [13.0521, 80.2255], Mylapore: [13.0368, 80.2676], Nungambakkam: [13.0569, 80.2425],
    Perambur: [13.121, 80.233], Porur: [13.0382, 80.1565], Royapettah: [13.054, 80.264], Sholinganallur: [12.901, 80.2279], 'T. Nagar': [13.0418, 80.2341],
    Tambaram: [12.9249, 80.1], Thoraipakkam: [12.9416, 80.2362], Vadapalani: [13.05, 80.2121], Velachery: [12.9815, 80.218],
  },
  Mumbai: {
    'Andheri East': [19.1136, 72.8697], 'Andheri West': [19.1364, 72.8296], 'Bandra West': [19.0596, 72.8295], Borivali: [19.2307, 72.8567], Chembur: [19.0522, 72.9005],
    Colaba: [18.9067, 72.8147], Dadar: [19.0178, 72.8478], Ghatkopar: [19.086, 72.9081], Goregaon: [19.1663, 72.8526], Juhu: [19.1075, 72.8263],
    Kandivali: [19.205, 72.852], Kurla: [19.0726, 72.8845], 'Lower Parel': [18.998, 72.83], Malad: [19.186, 72.848], Mulund: [19.1726, 72.9425],
    Powai: [19.1176, 72.906], Santacruz: [19.081, 72.841], 'Thane West': [19.2183, 72.9781], 'Vile Parle': [19.099, 72.844], Worli: [19.0176, 72.817],
  },
  Delhi: {
    'Connaught Place': [28.6315, 77.2167], 'Defence Colony': [28.573, 77.232], Dwarka: [28.5921, 77.046], 'Greater Kailash': [28.548, 77.238], 'Hauz Khas': [28.5494, 77.2001],
    Janakpuri: [28.6219, 77.0878], Kalkaji: [28.54, 77.259], 'Karol Bagh': [28.6519, 77.1909], 'Lajpat Nagar': [28.5677, 77.2433], 'Laxmi Nagar': [28.631, 77.277],
    'Mayur Vihar': [28.609, 77.295], 'Patel Nagar': [28.65, 77.168], Pitampura: [28.702, 77.131], 'Preet Vihar': [28.641, 77.295], 'Rajouri Garden': [28.6415, 77.121],
    Rohini: [28.7495, 77.0565], Saket: [28.5245, 77.2066], 'Vasant Kunj': [28.52, 77.158],
  },
  Pune: {
    Aundh: [18.558, 73.8075], Baner: [18.559, 73.7868], Camp: [18.515, 73.879], Chinchwad: [18.644, 73.799], Deccan: [18.5167, 73.8415],
    Hadapsar: [18.5089, 73.926], Hinjewadi: [18.5913, 73.7389], 'Kalyani Nagar': [18.548, 73.902], Kharadi: [18.5515, 73.9348], 'Koregaon Park': [18.5362, 73.893],
    Kothrud: [18.5074, 73.8077], Magarpatta: [18.515, 73.928], Pimpri: [18.6298, 73.7997], Shivajinagar: [18.5308, 73.8475], Swargate: [18.5018, 73.8636],
    'Viman Nagar': [18.5679, 73.9143], Wakad: [18.599, 73.762],
  },
  Kolkata: {
    Ballygunge: [22.527, 88.365], Behala: [22.498, 88.31], 'Dum Dum': [22.62, 88.43], Garia: [22.463, 88.39], Gariahat: [22.518, 88.368],
    'New Town': [22.592, 88.484], 'Park Street': [22.553, 88.352], 'Salt Lake': [22.58, 88.415], Tollygunge: [22.498, 88.346],
  },
}

/** Picked when the patient's area isn't listed: they type it. */
export const OTHER_AREA = 'Other area'

const norm = (s?: string) => (s ?? '').trim().toLowerCase()
const areasOf = (city?: string) => Object.entries(CITY_AREAS).find(([c]) => norm(c) === norm(city))?.[1]

/** The areas to pick from in a city (then "Other area"); none for a city we don't list. */
export function areaOptions(city?: string): string[] {
  const areas = areasOf(city)
  return areas ? [...Object.keys(areas).sort((a, b) => a.localeCompare(b)), OTHER_AREA] : []
}

/** An area's centre point, when the city's areas are listed. */
export function areaPoint(city?: string, area?: string): { lat: number; lng: number } | undefined {
  const point = Object.entries(areasOf(city) ?? {}).find(([a]) => norm(a) === norm(area))?.[1]
  return point ? { lat: point[0], lng: point[1] } : undefined
}

/** The form's area fields for a saved area: a listed one is picked, any other is typed. */
export function areaFields(city?: string, saved?: string): { area: string; areaOther: string } {
  const value = saved?.trim() ?? ''
  if (!value || !areasOf(city)) return { area: value, areaOther: '' }
  const listed = areaOptions(city).find((a) => a !== OTHER_AREA && norm(a) === norm(value))
  return listed ? { area: listed, areaOther: '' } : { area: OTHER_AREA, areaOther: value }
}

/** The area to save from the form. */
export const areaOf = (form: { area: string; areaOther: string }) => (form.area === OTHER_AREA ? form.areaOther.trim() : form.area.trim())
