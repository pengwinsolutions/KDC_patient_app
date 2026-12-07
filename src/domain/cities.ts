/**
 * Where the patient lives, asked at registration: the state first, then a city in it.
 * Every state and union territory is listed (the backend accepts exactly these names);
 * each has its main cities, and "Other city" lets the patient type a town that isn't listed.
 * Telangana and Andhra Pradesh, where KDC+ serves most, come first.
 */
export const STATE_CITIES: Record<string, readonly string[]> = {
  Telangana: ['Hyderabad', 'Secunderabad', 'Warangal', 'Hanamkonda', 'Karimnagar', 'Khammam', 'Nizamabad', 'Mahbubnagar', 'Nalgonda', 'Adilabad', 'Siddipet', 'Suryapet', 'Ramagundam', 'Mancherial', 'Sangareddy'],
  'Andhra Pradesh': ['Visakhapatnam', 'Vijayawada', 'Guntur', 'Nellore', 'Tirupati', 'Kurnool', 'Kakinada', 'Rajahmundry', 'Kadapa', 'Anantapur', 'Eluru', 'Ongole', 'Vizianagaram', 'Srikakulam', 'Chittoor'],
  'Andaman and Nicobar Islands': ['Port Blair'],
  'Arunachal Pradesh': ['Itanagar', 'Naharlagun', 'Pasighat', 'Tawang'],
  Assam: ['Guwahati', 'Silchar', 'Dibrugarh', 'Jorhat', 'Tezpur', 'Nagaon', 'Tinsukia'],
  Bihar: ['Patna', 'Gaya', 'Bhagalpur', 'Muzaffarpur', 'Darbhanga', 'Purnia', 'Arrah'],
  Chandigarh: ['Chandigarh'],
  Chhattisgarh: ['Raipur', 'Bhilai', 'Bilaspur', 'Korba', 'Durg', 'Rajnandgaon'],
  'Dadra and Nagar Haveli and Daman and Diu': ['Daman', 'Diu', 'Silvassa'],
  Delhi: ['New Delhi', 'Delhi'],
  Goa: ['Panaji', 'Margao', 'Vasco da Gama', 'Mapusa', 'Ponda'],
  Gujarat: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Bhavnagar', 'Jamnagar', 'Gandhinagar', 'Junagadh', 'Anand'],
  Haryana: ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Karnal', 'Hisar', 'Rohtak', 'Sonipat'],
  'Himachal Pradesh': ['Shimla', 'Dharamshala', 'Mandi', 'Solan', 'Kullu'],
  'Jammu and Kashmir': ['Srinagar', 'Jammu', 'Anantnag', 'Baramulla'],
  Jharkhand: ['Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro', 'Hazaribagh', 'Deoghar'],
  Karnataka: ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi', 'Dharwad', 'Belagavi', 'Kalaburagi', 'Ballari', 'Davanagere', 'Shivamogga', 'Tumakuru', 'Udupi'],
  Kerala: ['Thiruvananthapuram', 'Kochi', 'Kozhikode', 'Thrissur', 'Kollam', 'Kannur', 'Alappuzha', 'Palakkad', 'Kottayam'],
  Ladakh: ['Leh', 'Kargil'],
  Lakshadweep: ['Kavaratti'],
  'Madhya Pradesh': ['Bhopal', 'Indore', 'Jabalpur', 'Gwalior', 'Ujjain', 'Sagar', 'Rewa', 'Satna'],
  Maharashtra: ['Mumbai', 'Pune', 'Nagpur', 'Thane', 'Navi Mumbai', 'Nashik', 'Chhatrapati Sambhajinagar', 'Solapur', 'Kolhapur', 'Amravati', 'Nanded'],
  Manipur: ['Imphal', 'Thoubal', 'Churachandpur'],
  Meghalaya: ['Shillong', 'Tura', 'Jowai'],
  Mizoram: ['Aizawl', 'Lunglei', 'Champhai'],
  Nagaland: ['Kohima', 'Dimapur', 'Mokokchung'],
  Odisha: ['Bhubaneswar', 'Cuttack', 'Rourkela', 'Berhampur', 'Sambalpur', 'Puri', 'Balasore'],
  Puducherry: ['Puducherry', 'Karaikal', 'Mahe', 'Yanam'],
  Punjab: ['Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala', 'Bathinda', 'Mohali', 'Pathankot'],
  Rajasthan: ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer', 'Bikaner', 'Alwar', 'Bhilwara'],
  Sikkim: ['Gangtok', 'Namchi', 'Gyalshing'],
  'Tamil Nadu': ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tirunelveli', 'Vellore', 'Erode', 'Tiruppur', 'Thoothukudi', 'Hosur'],
  Tripura: ['Agartala', 'Dharmanagar', 'Udaipur'],
  'Uttar Pradesh': ['Lucknow', 'Kanpur', 'Noida', 'Ghaziabad', 'Agra', 'Varanasi', 'Prayagraj', 'Meerut', 'Bareilly', 'Aligarh', 'Gorakhpur', 'Moradabad'],
  Uttarakhand: ['Dehradun', 'Haridwar', 'Rishikesh', 'Haldwani', 'Roorkee', 'Nainital'],
  'West Bengal': ['Kolkata', 'Howrah', 'Durgapur', 'Asansol', 'Siliguri', 'Bardhaman', 'Kharagpur'],
}

/** In the order shown: Telangana and Andhra Pradesh, then the rest alphabetically. */
export const STATES = Object.keys(STATE_CITIES)

/** The last choice in every city list: type the city instead. */
export const OTHER_CITY = 'Other city'

/** The city choices for a state ([] until a state is picked). */
export const cityOptions = (state: string): string[] => (STATE_CITIES[state] ? [...STATE_CITIES[state], OTHER_CITY] : [])

/** The state a listed city belongs to (for profiles saved before the state was asked), or ''. */
export function stateOfCity(city: string): string {
  const name = city.trim().toLowerCase()
  if (!name) return ''
  return STATES.find((s) => STATE_CITIES[s].some((c) => c.toLowerCase() === name)) ?? ''
}

/** The form's fields for a saved state and city: a listed city is picked, any other goes in the text box. */
export function placeFields(savedState?: string, savedCity?: string): { state: string; city: string; cityOther: string } {
  const city = (savedCity ?? '').trim()
  const state = STATE_CITIES[savedState ?? ''] ? savedState! : stateOfCity(city)
  if (!city) return { state, city: '', cityOther: '' }
  if (state && STATE_CITIES[state].includes(city)) return { state, city, cityOther: '' }
  return { state, city: OTHER_CITY, cityOther: city }
}

/** The city to save from the form's fields. */
export const cityOf = (form: { city: string; cityOther: string }) => (form.city === OTHER_CITY ? form.cityOther.trim() : form.city)
