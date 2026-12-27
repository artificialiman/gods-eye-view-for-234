/**
 * What signup asks for: the campus (picked on the map) and the course of study.
 * Kept on this device until accounts exist. `opens` is the layer to open on.
 */
const KEY = 'cooperate-campus-ng:profile';
export const LAYERS = { '3d': '3D', timeline: 'Timeline', camera: 'Camera' };

export const profile = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  set(value) { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* private mode */ } },
};
export const layerFor = (me) => (me?.opens in LAYERS ? me.opens : '3d');

/** Suggestions while typing; any other course is accepted. */
export const COURSES = `Accounting|Actuarial Science|Agricultural Economics|Agricultural Engineering|Agriculture|Anatomy|Animal Science|Architecture|Banking and Finance|Biochemistry|Biology|Botany|Building|Business Administration|Chemical Engineering|Chemistry|Civil Engineering|Computer Engineering|Computer Science|Crop Science|Cyber Security|Dentistry|Economics|Education|Electrical and Electronics Engineering|English|Estate Management|Fine and Applied Arts|Fisheries and Aquaculture|Food Science and Technology|Forestry|French|Geography|Geology|Geophysics|Guidance and Counselling|History|Industrial Chemistry|Insurance|International Relations|Law|Linguistics|Marketing|Mass Communication|Materials and Metallurgical Engineering|Mathematics|Mechanical Engineering|Mechatronics Engineering|Medical Laboratory Science|Medicine and Surgery|Microbiology|Music|Nursing Science|Petroleum Engineering|Pharmacy|Philosophy|Physics|Physiology|Political Science|Psychology|Public Administration|Quantity Surveying|Radiography|Religious Studies|Sociology|Software Engineering|Soil Science|Statistics|Surveying and Geoinformatics|Theatre Arts|Urban and Regional Planning|Veterinary Medicine|Zoology`.split('|');
