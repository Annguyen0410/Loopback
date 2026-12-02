/**
 * World city lights — a bundled dataset of ~200 major cities (every continent,
 * every large country), used for the "Major cities" map layer. Offline, zero
 * network: the map must always show city lights even when every feed is down.
 *
 * pop = metro population in millions (rounded, order-of-magnitude honest).
 * Format is compact on purpose — one row per city, parsed once at module load.
 */

const RAW = `
Beijing|China|39.90|116.40|21.5
Shanghai|China|31.23|121.47|24.9
Guangzhou|China|23.13|113.26|13.9
Shenzhen|China|22.54|114.06|12.6
Chengdu|China|30.57|104.07|11.4
Hong Kong|China|22.32|114.17|7.5
Tokyo|Japan|35.68|139.69|37.4
Osaka|Japan|34.69|135.50|19.0
Seoul|South Korea|37.57|126.98|25.5
Busan|South Korea|35.18|129.08|3.4
Delhi|India|28.61|77.21|32.9
Mumbai|India|19.08|72.88|21.3
Kolkata|India|22.57|88.36|15.1
Bangalore|India|12.97|77.59|13.6
Chennai|India|13.08|80.27|11.5
Hyderabad|India|17.39|78.49|10.5
Dhaka|Bangladesh|23.81|90.41|22.5
Karachi|Pakistan|24.86|67.01|17.0
Lahore|Pakistan|31.55|74.34|13.5
Islamabad|Pakistan|33.68|73.05|1.2
Jakarta|Indonesia|-6.21|106.85|34.5
Surabaya|Indonesia|-7.26|112.75|2.9
Bandung|Indonesia|-6.92|107.61|2.5
Manila|Philippines|14.60|120.98|24.9
Bangkok|Thailand|13.76|100.50|17.1
Hanoi|Vietnam|21.03|105.85|8.4
Ho Chi Minh City|Vietnam|10.82|106.63|9.3
Da Nang|Vietnam|16.05|108.21|1.2
Singapore|Singapore|1.35|103.82|5.9
Kuala Lumpur|Malaysia|3.14|101.69|8.2
Yangon|Myanmar|16.87|96.20|5.6
Phnom Penh|Cambodia|11.56|104.92|2.3
Vientiane|Laos|17.97|102.63|0.9
Taipei|Taiwan|25.03|121.57|7.0
Riyadh|Saudi Arabia|24.71|46.68|7.7
Jeddah|Saudi Arabia|21.49|39.19|4.8
Tehran|Iran|35.69|51.39|9.5
Baghdad|Iraq|33.31|44.36|7.5
Dubai|UAE|25.20|55.27|3.6
Abu Dhabi|UAE|24.45|54.38|1.5
Kuwait City|Kuwait|29.38|47.99|3.1
Doha|Qatar|25.29|51.53|2.4
Istanbul|Turkey|41.01|28.98|15.8
Ankara|Turkey|39.93|32.86|5.7
Moscow|Russia|55.76|37.62|12.6
Saint Petersburg|Russia|59.93|30.34|5.4
Novosibirsk|Russia|55.03|82.92|1.6
Cairo|Egypt|30.04|31.24|21.8
Alexandria|Egypt|31.20|29.92|5.5
Lagos|Nigeria|6.52|3.38|15.4
Abuja|Nigeria|9.06|7.49|3.8
Nairobi|Kenya|-1.29|36.82|5.1
Addis Ababa|Ethiopia|9.03|38.74|5.2
Johannesburg|South Africa|-26.20|28.05|6.1
Cape Town|South Africa|-33.92|18.42|4.8
Durban|South Africa|-29.86|31.02|3.2
Casablanca|Morocco|33.57|-7.59|3.8
Algiers|Algeria|36.75|3.06|2.9
Tunis|Tunisia|36.81|10.18|2.4
Kinshasa|DR Congo|-4.44|15.27|15.6
Khartoum|Sudan|15.50|32.56|6.2
Dakar|Senegal|14.72|-17.47|3.3
Accra|Ghana|5.60|-0.19|2.6
London|United Kingdom|51.51|-0.13|14.3
Manchester|United Kingdom|53.48|-2.24|2.8
Paris|France|48.86|2.35|11.2
Lyon|France|45.76|4.84|2.3
Marseille|France|43.30|5.37|1.9
Berlin|Germany|52.52|13.41|3.6
Munich|Germany|48.14|11.58|3.0
Frankfurt|Germany|50.11|8.68|2.3
Hamburg|Germany|53.55|9.99|1.9
Rome|Italy|41.90|12.50|4.3
Milan|Italy|45.46|9.19|3.2
Naples|Italy|40.85|14.27|2.2
Madrid|Spain|40.42|-3.70|6.8
Barcelona|Spain|41.39|2.17|5.6
Lisbon|Portugal|38.72|-9.14|3.0
Amsterdam|Netherlands|52.37|4.90|2.5
Rotterdam|Netherlands|51.92|4.48|1.0
Brussels|Belgium|50.85|4.35|2.1
Vienna|Austria|48.21|16.37|2.0
Zurich|Switzerland|47.38|8.54|1.4
Warsaw|Poland|52.23|21.01|3.1
Krakow|Poland|50.06|19.94|0.8
Prague|Czechia|50.08|14.44|2.2
Budapest|Hungary|47.50|19.04|1.8
Bucharest|Romania|44.43|26.10|1.8
Athens|Greece|37.98|23.73|3.6
Stockholm|Sweden|59.33|18.07|2.4
Oslo|Norway|59.91|10.75|1.1
Copenhagen|Denmark|55.68|12.57|1.4
Helsinki|Finland|60.17|24.94|1.3
Kyiv|Ukraine|50.45|30.52|3.0
Dublin|Ireland|53.35|-6.26|1.4
New York|United States|40.71|-74.01|18.8
Los Angeles|United States|34.05|-118.24|12.5
Chicago|United States|41.88|-87.63|8.9
Houston|United States|29.76|-95.37|7.1
Phoenix|United States|33.45|-112.07|5.0
Philadelphia|United States|39.95|-75.17|5.7
San Antonio|United States|29.42|-98.49|2.6
San Diego|United States|32.72|-117.16|3.3
Dallas|United States|32.78|-96.80|6.5
San Jose|United States|37.34|-121.89|2.0
Austin|United States|30.27|-97.74|2.3
San Francisco|United States|37.77|-122.42|3.3
Seattle|United States|47.61|-122.33|4.0
Denver|United States|39.74|-104.99|2.9
Boston|United States|42.36|-71.06|4.4
Miami|United States|25.76|-80.19|6.1
Atlanta|United States|33.75|-84.39|6.1
Detroit|United States|42.33|-83.05|3.5
Washington|United States|38.91|-77.04|6.3
Las Vegas|United States|36.17|-115.14|2.3
Toronto|Canada|43.65|-79.38|6.4
Montreal|Canada|45.50|-73.57|4.3
Vancouver|Canada|49.28|-123.12|2.6
Mexico City|Mexico|19.43|-99.13|22.3
Guadalajara|Mexico|20.66|-103.35|5.4
Monterrey|Mexico|25.69|-100.32|4.9
Sao Paulo|Brazil|-23.55|-46.63|22.4
Rio de Janeiro|Brazil|-22.91|-43.17|13.6
Brasilia|Brazil|-15.79|-47.88|4.8
Salvador|Brazil|-12.97|-38.50|3.9
Buenos Aires|Argentina|-34.60|-58.38|15.4
Cordoba|Argentina|-31.42|-64.18|1.6
Santiago|Chile|-33.45|-70.67|6.9
Lima|Peru|-12.05|-77.04|11.2
Bogota|Colombia|4.71|-74.07|11.3
Caracas|Venezuela|10.48|-66.90|2.9
Quito|Ecuador|-0.18|-78.47|2.0
La Paz|Bolivia|-16.50|-68.15|1.9
Montevideo|Uruguay|-34.90|-56.16|1.8
Havana|Cuba|23.11|-82.37|2.1
Sydney|Australia|-33.87|151.21|5.4
Melbourne|Australia|-37.81|144.96|5.2
Brisbane|Australia|-27.47|153.03|2.6
Perth|Australia|-31.95|115.86|2.1
Adelaide|Australia|-34.93|138.60|1.4
Auckland|New Zealand|-36.85|174.76|1.7
Wellington|New Zealand|-41.29|174.78|0.4
Port Moresby|Papua New Guinea|-9.44|147.18|0.4
Suva|Fiji|-18.14|178.44|0.1
Honolulu|United States|21.31|-157.86|1.0
Astana|Kazakhstan|51.17|71.45|1.3
Tashkent|Uzbekistan|41.30|69.24|2.6
Baku|Azerbaijan|40.41|49.87|2.3
Tbilisi|Georgia|41.72|44.79|1.2
Yerevan|Armenia|40.18|44.51|1.1
Minsk|Belarus|53.90|27.57|2.0
Almaty|Kazakhstan|43.24|76.89|2.1
Ulaanbaatar|Mongolia|47.89|106.91|1.6
Colombo|Sri Lanka|6.93|79.85|2.5
Kathmandu|Nepal|27.72|85.32|1.5
Kabul|Afghanistan|34.53|69.17|4.6
Tehran|Iran|35.69|51.39|9.5
Sanaa|Yemen|15.37|44.19|3.0
Damascus|Syria|33.51|36.29|2.5
Beirut|Lebanon|33.89|35.50|2.4
Amman|Jordan|31.95|35.93|4.0
Jerusalem|Israel|31.77|35.21|0.9
Tel Aviv|Israel|32.08|34.78|4.4
Dhaka|Bangladesh|23.81|90.41|22.5
Harbin|China|45.80|126.53|6.1
Xi'an|China|34.34|108.94|8.5
Wuhan|China|30.59|114.31|8.3
Chongqing|China|29.56|106.55|15.9
Tianjin|China|39.13|117.20|13.9
Kanpur|India|26.45|80.33|3.1
Lahore|Pakistan|31.55|74.34|13.5
Luanda|Angola|-8.84|13.23|8.9
Dar es Salaam|Tanzania|-6.79|39.21|7.4
Luanda|Angola|-8.84|13.23|8.9
Kampala|Uganda|0.35|32.58|3.7
Abidjan|Ivory Coast|5.36|-4.01|5.6
Douala|Cameroon|4.05|9.70|3.7
Maputo|Mozambique|-25.97|32.57|1.1
Lusaka|Zambia|-15.39|28.32|2.5
Harare|Zimbabwe|-17.83|31.05|1.6
Kigali|Rwanda|-1.94|30.06|1.2
`;

/** One city record. `p` is metro population in millions. */
export const CITIES = (() => {
  const out = [];
  const seen = new Set();
  for (const line of RAW.split("\n")) {
    const s = line.trim();
    if (!s) continue;
    const [name, country, lat, lng, p] = s.split("|");
    const key = name + "|" + country;
    if (seen.has(key)) continue; // the raw list is hand-merged; a dupe must never render twice
    seen.add(key);
    out.push({ name, country, lat: Number(lat), lng: Number(lng), pop: Number(p) });
  }
  return out;
})();
