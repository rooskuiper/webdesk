# WebDesk
*Roos Kuiper*  
  
## About
WebDesk is een intuïtieve webapp waar plannen, organiseren en aantekeningen maken samenkomen in één knusse digitale "studieruimte". De app is met name gericht op studenten, omdat zij hiermee hun rooster, agendapunten, taken en aantekeningen binnen handbereik hebben en met elkaar kunnen verbinden. Overigens is WebDesk geschikt voor iedereen die graag overzicht wil creëren en hun workflow wil verbeteren zonder daarbij in te leveren op sfeer. Na een korte tutorial zijn alle functies gemakkelijk te navigeren. Je hebt dus ook geen skills of voorkennis nodig om WebDesk te gebruiken.

[**Bekijk hier de screencast**](https://youtu.be/HdBiC7UjGxY)

## Features
### Homepagina 
De homepagina is ingericht als studeerkamer. Je kan de kalender aan de muur of het open notitieboek op het bureau aanklikken om deze functies te gebruiken. Ook is er een werkend klokje en is het uitzicht uit het raam gebaseerd op live weerdata van het KNMI.

<img src="./README_imgs/home_page.png" alt="Homepagina" width="800">

### Kalender
Op de kalender pagina kan je per week evenementen toevoegen en bewerken. Aan deze evenementen kan je notities uit het notitieboek linken met een shortcut. Je kan je Google Calendar en je MyTimetable rooster integreren in je kalender met een ICS-URL. Deze worden per uur gesynchroniseerd, maar kunnen ook handmatig ververst worden. Daarnaast zijn er per week een to-do lijstje waar je taken aan kan toevoegen en afvinken en een stickynote voor kleine notities en reminders.

<img src="./README_imgs/kalender_page.png" alt="Kalender" width="800">
<img src="./README_imgs/event_form.png" alt="Evenement aanmaken" width="800">

### Notitieboek
In het notitieboek kan je grotere aantekeningen maken die kunnen worden ingedeeld op collectie en onderwerp. Zo kan je je notities bijvoorbeeld organiseren op vak en datum. Je kan tekst opmaken en er is een sneltoets voor het aanmaken van kalender evenementen vanuit je notitieboek. Zo hoef je je notities niet te sluiten wanneer er tijdens een college of meeting een belangrijke datum wordt genoemd. Ook kan je gemakkelijk pagina's invoegen of verwijderen.

<img src="./README_imgs/index.png" alt="Index" width="800">
<img src="./README_imgs/spread.png" alt="Notitie" width="800">

## Installatie
Helaas runt WebDesk op dit moment niet op een openbare server, waardoor het alleen lokaal op jouw computer gerund kan worden. Daarvoor moet je wel eerst zelf met [PostgreSQL](https://www.postgresql.org/) een database maken en de omgevingsvariabele dezelfde naam geven als in create.py: `WEBDESK_URL`. Ook staat de API key voor het veranderende weerbeeld niet online. Deze kan je zelf op [Weerlive](https://weerlive.nl/delen.php) aanmaken en in een .env bestand zetten in de webdesk folder als `WEERLIVE_API_KEY=<key>`.

1. Clone de repository met `git clone https://github.com/rooskuiper/webdesk` in je terminal.
2. Navigeer naar de webdesk folder met `cd webdesk`.
3. Maak een virtual environment met `python -m venv .venv` vanuit de webdesk folder.
4. Installeer daarin alle packages in requirements.txt met `pip install -r requirements.txt`. 
5. Run `psql -U postgres` in de terminal, voer je wachtwoord in, en voer vervolgens `CREATE DATABASE webdesk;` uit.
6. Voeg `WEBDESK_URL` toe aan de omgevingsvariabelen en zet een pad naar `postgresql://postgres:<pswd>@localhost/webdesk`  
  *(Mocht dat niet werken, gebruik dan* `export WEBDESK _URL="postgresql://localhost/webdesk"` *in de terminal.)*  
7. Voer `py create.py` uit om de tables in de database te maken.
8. Vraag een API key aan bij [Weerlive](https://weerlive.nl/delen.php).
9. Maak een .env bestand in de webdesk folder en zet daarin `WEERLIVE_API_KEY=<key>` met je eigen API key in de plaats van `<key>`.
10. Run daarna `flask run --debug` in je terminal, kopieer de URL en plak die in je browser.

## Bronvermelding
Voor het maken van de welkompagina, homepagina, registratie en login pagina's zijn bewerkte en geregenereerde versies van een AI-gegenereerde afbeelding van [Shukudan](https://www.shukudan.com/blog/2026-06-14-summer-school-homework-schedule.html) (2026) gebruikt. Voor de achtergrond van het notitieboek is een afbeelding van [Vecteezy](https://www.vecteezy.com/vector-art/699098-detailed-wood-texture-background) (Free Licence) gebruikt.

## AI statement
Voor het genereren van code en afbeeldingen is [Gemini](https://gemini.google.com/) (Google, 2026) gebruikt.
