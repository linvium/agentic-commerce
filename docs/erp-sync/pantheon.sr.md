# Povezivanje Pantheona sa web prodavnicom

Uputstvo za programera na strani ERP-a. Pantheon ne mora biti dostupan s interneta: sve pozive šalje on, prema našem API-ju.

Svi primjeri su izmišljeni.

## 1. Pristup

**Osnovna adresa** je adresa vašeg okruženja prodavnice (dobijate je od nas), a sve putanje počinju sa `/admin/api`:

```
https://<adresa-okruzenja>/admin/api
```

**Ključ.** Svaki poziv nosi zaglavlje:

```
Authorization: Bearer rk_...
```

Ključ dobijate od administratora prodavnice. Vezan je za vašu Pantheon konekciju i ima samo dvije dozvole:

| Dozvola         | Za šta                                                                            |
| --------------- | --------------------------------------------------------------------------------- |
| `erp_sync:push` | slanje podataka (kategorije, artikli, cijene, zaliha, potvrde i statusi narudžbi) |
| `erp_sync:read` | provjera veze i čitanje novih narudžbi                                            |

Ključ čuvajte kao lozinku. Ako procuri, tražite novi.

## 2. Provjera veze

Prije svega drugog:

```bash
curl -H "Authorization: Bearer $KLJUC" "$ADRESA/admin/api/erp-sync/info"
```

```json
{
  "connection_id": "con_...",
  "connection_name": "Pantheon",
  "profile": "pantheon",
  "datasets": [
    "kategorije",
    "artikli",
    "cijene",
    "cijene_grupa",
    "zaliha",
    "narudzbe_preuzete",
    "narudzbe_status"
  ],
  "max_records": { "categories": 500, "products": 500, "prices": 2000 },
  "server_time": "2026-12-22T11:39:11.000Z"
}
```

Ako dobijete ovakav odgovor, ključ i konekcija su ispravni.

## 3. Tri poziva

| Poziv                  | Šta radi             | Koliko često (preporuka)                    |
| ---------------------- | -------------------- | ------------------------------------------- |
| `POST /erp-sync/push`  | šaljete podatke      | artikli i cijene po izmjeni, zaliha redovno |
| `GET /erp-sync/orders` | čitate nove narudžbe | svake 2 minute                              |
| `GET /erp-sync/info`   | provjera veze        | po potrebi                                  |

## 4. Slanje podataka

Tijelo zahtjeva je JSON:

```json
{
  "dataset": "zaliha",
  "izvezeno": "2026-12-22T12:39:11+01:00",
  "podaci": [{ "sifra": "20052", "kolicina": 4 }]
}
```

- `dataset` — obavezno, vidi ispod.
- `podaci` — obavezno, niz zapisa (najmanje jedan).
- `izvezeno` — trenutak izvoza s vremenskom zonom. Nije obavezno, ali ga šaljite: po njemu se starije stanje zalihe ne prepisuje preko novijeg.
- `opis` i `broj_zapisa` smijete slati, zanemaruju se. Nepoznata polja u zapisu takođe.
- `sifra` je **tekst** od 1 do 16 znakova i čuva se tačno kako je poslana (vodeće nule ostaju).

```bash
curl -X POST "$ADRESA/admin/api/erp-sync/push" \
  -H "Authorization: Bearer $KLJUC" -H "Content-Type: application/json" \
  --data @zaliha.json
```

Redoslijed pri prvom punjenju: **kategorije → artikli → cijene → zaliha**.

Ponovno slanje istih podataka je bezbjedno: zapisi se prepoznaju po šifri (ili broju) i ne dupliraju se.

### 4.1 `kategorije`

```json
{
  "dataset": "kategorije",
  "podaci": [
    { "sifra": "70", "naziv": "Torbe", "podkategorije": [{ "sifra": "71", "naziv": "Ruksaci" }] }
  ]
}
```

Ista šifra potkategorije smije postojati pod više kategorija.

### 4.2 `artikli`

```json
{
  "dataset": "artikli",
  "podaci": [
    {
      "sifra": "60001",
      "naziv": "Probni ruksak",
      "aktivan": true,
      "barkodovi": ["4006381333931"],
      "jedinica_mjere": "KOM",
      "kategorija_sifra": "70",
      "podkategorija_sifra": "71",
      "pdv_procenat": 17,
      "tezina_neto": 0.8,
      "tezina_bruto": 0.95,
      "opis": "Ruksak zapremine 20 litara."
    }
  ]
}
```

Obavezno: `sifra`, `naziv`, `aktivan`. Težine su u kilogramima.

- Novi aktivan artikal se pravi kao **neobjavljen** nacrt; objavljuje ga prodavnica (slike, tekst).
- Novi neaktivan artikal se ne pravi (upozorenje `INACTIVE_NOT_CREATED`).
- `aktivan: false` za postojeći artikal uklanja ga iz prodavnice (arhivira). `aktivan: true` ga ne objavljuje sam.
- Opis se upisuje samo kad se artikal prvi put napravi; poslije ga uređuje prodavnica. Koja se ostala polja mijenjaju, određuje podešavanje konekcije.
- Kao GTIN se uzima prvi barkod, ako je ispravan.

### 4.3 `cijene`

```json
{
  "dataset": "cijene",
  "podaci": [{ "sifra": "60001", "cijena_bez_pdv": 51.2, "mpc_sa_pdv": 59.9 }]
}
```

Potrebna je bar jedna od te dvije cijene. Ako prodavnica vodi cijene s PDV-om, koristi se `mpc_sa_pdv`, inače `cijena_bez_pdv`; ona koja nedostaje se izračuna po stopi artikla. Polja `akcijska_mpc_sa_pdv`, `akcija_od` i `akcija_do` se za sada zanemaruju.

### 4.4 `cijene_grupa`

```json
{
  "dataset": "cijene_grupa",
  "podaci": [{ "pricelist_cid": 3, "sifra": "60001", "cijena_bez_pdv": 46.0 }]
}
```

`pricelist_cid` mora biti upisan u podešavanjima konekcije (za koju grupu kupaca i koji cjenovnik važi). Polje `cijena_sa_pdv` nije obavezno.

### 4.5 `zaliha`

```json
{ "dataset": "zaliha", "podaci": [{ "sifra": "60001", "kolicina": 4 }] }
```

`kolicina` je cijeli broj i predstavlja fizičko stanje. Negativna vrijednost se upisuje kao 0 (upozorenje `NEGATIVE_QUANTITY_CLAMPED`).

## 5. Odgovor na slanje

HTTP 200 znači da je zahtjev ispravan, **i kad su neki zapisi odbijeni**. Uvijek pročitajte `rejected` i `results`.

```json
{
  "run_id": "esr_...",
  "dataset": "stock",
  "received": 1871,
  "applied": 412,
  "unchanged": 1457,
  "rejected": 2,
  "results": [
    { "index": 17, "key": "32021", "status": "rejected", "code": "UNKNOWN_SKU" },
    { "index": 40, "key": "30001", "status": "warning", "code": "NEGATIVE_QUANTITY_CLAMPED" }
  ]
}
```

- `index` je redni broj zapisa u vašem `podaci` (od 0), `key` je šifra ili broj.
- `status: "warning"` znači da zapis nije odbijen.
- U `results` su samo odbijeni zapisi i upozorenja (najviše 1000).
- Kod `kategorije` brojevi broje i kategorije i potkategorije.

## 6. Narudžbe

### 6.1 Čitanje

```bash
curl -H "Authorization: Bearer $KLJUC" "$ADRESA/admin/api/erp-sync/orders?limit=50"
```

`limit` je od 1 do 200 (podrazumijevano 50). Najstarije narudžbe dolaze prve; `ima_jos: true` znači da ih ima još.

```json
{
  "dataset": "narudzbe",
  "izvezeno": "2026-12-22T12:40:00+01:00",
  "broj_zapisa": 1,
  "ima_jos": false,
  "podaci": [
    {
      "broj": "1042",
      "id": "ord_...",
      "datum": "2026-12-22T12:31:05+01:00",
      "status": "nova",
      "valuta": "BAM",
      "nacin_placanja": "POVZ",
      "placeno": false,
      "napomena": null,
      "kupac": {
        "id": null,
        "vrsta": "fizicko_lice",
        "ime": "Test",
        "prezime": "Kupac",
        "firma": null,
        "email": "kupac@example.com",
        "telefon": "+38765000001",
        "pdv_broj": null,
        "jib": null,
        "pricelist_cid": 0
      },
      "adresa_dostave": {
        "ime": "Test",
        "prezime": "Kupac",
        "firma": null,
        "ulica": "Testna ulica 1",
        "postanski_broj": "78000",
        "grad": "Banja Luka",
        "drzava": "BA",
        "telefon": "+38765000001"
      },
      "adresa_racuna": {
        "ime": "Test",
        "prezime": "Kupac",
        "firma": null,
        "ulica": "Testna ulica 1",
        "postanski_broj": "78000",
        "grad": "Banja Luka",
        "drzava": "BA",
        "telefon": "+38765000001"
      },
      "stavke": [
        {
          "rb": 1,
          "sifra": "60001",
          "naziv": "Probni ruksak",
          "kolicina": 1,
          "cijena_bez_pdv": "51.1966",
          "rabat_procenat": "0.00",
          "cijena_sa_rabatom_bez_pdv": "51.1966",
          "pdv_procenat": "17",
          "iznos_sa_pdv": "59.90"
        }
      ],
      "postarina": { "sifra": "TRO_POSTARINA", "iznos_bez_pdv": "5.9829", "iznos_sa_pdv": "7.00" },
      "ukupno_sa_pdv": "66.90"
    }
  ]
}
```

Iznosi su **tekst** s decimalnom tačkom. `postarina` je `null` kad je dostava besplatna. `nacin_placanja` je šifra iz podešavanja konekcije (ili `null` ako za taj način nije upisana).

**Ista narudžba dolazi pri svakom čitanju dok je ne potvrdite.** Zato prvo provjerite da je već niste unijeli (po `broj`).

### 6.2 Potvrda preuzimanja (`narudzbe_preuzete`)

Kad narudžbu unesete u Pantheon, pošaljite broj svog dokumenta:

```json
{
  "dataset": "narudzbe_preuzete",
  "podaci": [{ "broj": "1042", "pantheon_broj": "26-0100-000123" }]
}
```

Poslije potvrde narudžba se više ne vraća. Ista potvrda poslana ponovo ne mijenja ništa.

### 6.3 Status narudžbe (`narudzbe_status`)

```json
{
  "dataset": "narudzbe_status",
  "podaci": [
    {
      "broj": "26-0100-000123",
      "status": "poslana",
      "broj_posiljke": "RB123456789BA",
      "kurir": "BH Pošta"
    },
    { "broj": "1043", "status": "otkazana", "napomena": "Kupac odustao" }
  ]
}
```

- `broj` je vaš `pantheon_broj` ili naš `broj` narudžbe.
- `status` je `poslana` ili `otkazana`.
- `broj_posiljke`, `kurir` (do 40 znakova) i `napomena` nisu obavezni.
- Kupac dobija obavještenje. Ako je narudžba već plaćena, otkazivanje otvara povrat novca koji prodavnica prvo provjerava.
- Poslana narudžba se ne može otkazati (`ORDER_STATE`).

## 7. Greške

### 7.1 Cijeli zahtjev odbijen

Odgovor ima oblik `{ "errors": [ { "code": "...", "field": "...", "message": "...", "details": {} } ], "request_id": "req_..." }`. Kad prijavljujete problem, pošaljite `request_id`.

| Kod                            | HTTP | Šta znači                                                        |
| ------------------------------ | ---- | ---------------------------------------------------------------- |
| `UNAUTHENTICATED`              | 401  | ključ nedostaje ili nije ispravan                                |
| `PERMISSION_DENIED`            | 403  | ključ nema potrebnu dozvolu                                      |
| `ERP_SYNC_NOT_BOUND`           | 403  | ključ nije vezan za ERP konekciju                                |
| `ERP_SYNC_CONNECTION_INACTIVE` | 409  | konekcija nije aktivna                                           |
| `ERP_SYNC_SETTINGS_INCOMPLETE` | 422  | nedostaje podešavanje konekcije (`details.setting`) — javite nam |
| `ERP_SYNC_DATASET_UNKNOWN`     | 422  | nepoznat `dataset`                                               |
| `ERP_SYNC_TOO_MANY_RECORDS`    | 422  | previše zapisa (`details.max`)                                   |
| `INVALID`                      | 422  | tijelo zahtjeva nije ispravno                                    |
| `ERP_SYNC_PROFILE_UNKNOWN`     | 500  | greška u podešavanju — javite nam                                |

Kod odgovora 429 ili 5xx pokušajte ponovo kasnije (poštujte zaglavlje `Retry-After`).

### 7.2 Pojedinačni zapisi (u `results`)

| Kod                          | Šta znači                                            |
| ---------------------------- | ---------------------------------------------------- |
| `INVALID_RECORD`             | polje u `field` nedostaje ili nije ispravno          |
| `UNKNOWN_SKU`                | nema artikla s tom šifrom; prvo pošaljite artikal    |
| `UNKNOWN_CATEGORY`           | upozorenje: artikal je upisan bez kategorije         |
| `UNKNOWN_TAX_CLASS`          | upozorenje: nema podešene klase za taj PDV           |
| `INVALID_BARCODE`            | upozorenje: barkod nije ispravan GTIN                |
| `INACTIVE_NOT_CREATED`       | upozorenje: neaktivan artikal nije napravljen        |
| `NEGATIVE_QUANTITY_CLAMPED`  | upozorenje: negativna količina upisana kao 0         |
| `STALE_SNAPSHOT`             | stanje je starije od već upisanog                    |
| `TAX_RATE_UNKNOWN`           | cijena se ne može preračunati jer nema poreske stope |
| `UNMAPPED_GROUP`             | `pricelist_cid` nije podešen                         |
| `UNKNOWN_ORDER`              | nema narudžbe s tim brojem                           |
| `ORDER_ALREADY_ACKNOWLEDGED` | narudžba već ima drugi broj (`details.current`)      |
| `ORDER_STATE`                | stanje narudžbe to ne dozvoljava (`details.code`)    |

Mogući su i drugi kodovi koje vrati dio sistema koji upisuje podatak; javite nam ako ne znate šta znače.

## 8. Ograničenja

- Tijelo zahtjeva: najviše 1 MB.
- Zapisa po zahtjevu: `artikli` i `kategorije` 500, ostalo 2000.
- Veće količine podijelite u više zahtjeva.
- Smijete slati zaglavlje `Idempotency-Key` (nasumična vrijednost po zahtjevu) kad ponavljate zahtjev poslije prekida veze.
