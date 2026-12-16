# Review
*M.b.v Rik en Tristan*

1. **Probleem**: Er staan nog ongebruikte of onnodige bestanden en stukken code in de repository.  
**Verbetering**: Door mijn code en bestanden heen gaan en alles wat niet meer nodig is weghalen.  
**Afweging**: Mogelijk is het niet altijd even goed zichtbaar welke code daadwerkelijk niet meer wordt gebruikt en bestaat het risico dat ik onbedoeld dingen weghaal die wel nog gebruikt worden.  
**Voorbeeld**: Er staat een afbeelding in de images folder die niet meer wordt gebruikt, die kan ik gemakkelijk weghalen. In notitieboek.js staat in de functie renderIndexPage() nogsteeds de parameter _indexCount, terwijl die na veranderingen in de functie niet meer nodig is, ook die kan veilig weg. Overigens worden bepaalde functies in ditzelfde bestand, zoals renderSpread(), meermaals aangeroepen in verschillende functies. Het is voor mij moeilijk te zien in welke gevallen dit niet meer nodig is en ik het dus veilig weg kan halen en wanneer dit iets zou breken.  

2. **Probleem**: Van sommige bestanden is het niet duidelijk wat hun functie is.  
**Verbetering**: Aan het begin van ieder bestand een docstring met een korte omschrijving maken van wat de inhoud van een bestand doet.  
**Afweging**: Voor sommige bestanden is het al vrij duidelijk wat hun functie is, bijvoorbeeld door de bestandsnaam of de code zelf. Dan zorgen docstrings voor onnodige extra lines.  
**Voorbeeld**: In create.py staan geen docstrings of comments met beschrijvingen van wat het bestand en de functies daarin doen. Ik zou aan het begin van het bestand een docstring kunnen zetten met uitleg over hoe het de in models.py gedefinieerde classes gebruikt om tabellen in een database op te bouwen. Aan de andere kant is het maar een heel kort stukje code waaruit vrij duidelijk wordt wat het doet door de environment variabele van de database en de SQLAlchemy functies die worden aangeroepen.  

3. **Probleem**: JavaScript wordt onnodig vaak gebruikt.  
**Verbetering**: JavaScript code vervangen voor oplossingen in HTML en Python/Flask.  
**Afweging**: Stylistisch gezien vind ik de waarschuwingen die met Javascript gecodeerd zijn er mooier uit zien en een aantal fouten kan onderschept worden zonder de backend aan te spreken en de pagina te hoeven herladen. Het zorgt wel voor extra veel code.  
**Voorbeeld**: De login en registratiepagina's zijn nu deels gemaakt met JavaScript, waardoor ik (Nederlandse) waarschuwingen kan tonen in het formulier als een input niet klopt. Strict gezien had ik deze waarschuwingen niet nodig gehad omdat er al vergelijkbare waarschuwingen in app.py staan, maar die worden pas gegeven bij een verzoek aan de backend.  

4. **Probleem**: De variabelen in mijn JavaScript-bestanden staan op verschillende plekken in het bestand, wat het minder leesbaar maakt.  
**Verbetering**: Alle globale variabelen naar bovenaan het bestand verplaatsen.  
**Afweging**: Variabelen vlak boven de functie waar ze voor het eerst worden gebruikt zetten kan ook juist overzichtelijker zijn, omdat je niet eerst naar boven hoeft te scrollen in het bestand om die variabele te zoeken.
**Voorbeeld**: In kalender.js staan variabelen boven de functie waar ze voor het eerst worden gebruikt. Overigens is dat in notitieboek.js niet zo. Ik ben er eerlijk gezegd nog niet helemaal uit welke optie nou beter is.

5. **Probleem**: Er staan comments in de code die alleen relevant zijn voor mijzelf.  
**Verbetering**: Door mijn code heen gaan en alle comments verwijderen of vervangen door een comment die een algemenere uitleg geeft over dat stuk code.    
**Afweging**: Die comments kunnen nogsteeds relevant zijn voor mij en alle code uitkammen kost veel tijd.  
**Voorbeeld**: In models.py staat nog een comment met "evt nullable=True voor deadlines". Deze wijziging is intussen doorgevoerd en de comment kan dus weg. Daarentegen zijn er mogelijk nog andere suggesties die ik bij stukken code heb geschreven die ik nog in overweging moet nemen. Deze kan ik eventueel verwijderen uit de code en in plaats daarvan in mijn notities schrijven.  

6. **Probleem**: Voor bepaalde foutmeldingen wordt niet expliciet aangegeven wat er exact fout gaat.  
**Oplossing**: De functie voor het returnen van een foutmelding (intern) opsplitsen zodat voor iedere error een andere message wordt gereturnd.  
**Afweging**: Het kan onnodig veel code opleveren en is afhankelijk van de userinterface niet altijd nodig.   
**Voorbeeld**: create_event() in app.py returnt een error message met "Ongeldige gegevens." voor een ongeldige evenementstitel of starttijd. Daaruit wordt niet duidelijk welke van de twee variabelen onjuist is. Dit zou opgesplitst kunnen worden in aparte error messages voor een ongeldige titel en een onjuiste begintijd. Overigens staat in register() ook een functie die een foutmelding returnt als een of meerdere voorwaarden niet kloppen, maar die zou de gebruiker zelf gemakkelijk kunnen checken door te kijken wat er nog niet is ingevuld in het registratieformulier.

7. **Probleem**: Code en comments hebben geen eenduidige structuur.  
**Oplossing**: Één structuur kiezen en de code en comments hiernaar aanpassen.  
**Afweging**: Met het verplaatsen van variabelen en functies bestaat het risico dat ik de functionaliteit van de code verstoor. Ik moet dus goed opletten dat deze nogsteeds ten opzichte van elkaar op de juiste volgorde staan.  
**Voorbeeld**: Zoals eerder genoemd staan in sommige bestanden mijn globale JavaScript variabelen door het hele bestand en in andere bestanden gezamenlijk aan de bovenkant. Ik kan beter één van deze twee indelingen kiezen om de netheid van mijn code te bevorderen. Ook zijn mijn comments in zowel het Engels als het Nederlands en gebruik ik soms wel dashes (---) voor het scheiden van blokken code en soms niet. Ik kan het beste één taal en stijl kiezen voor mijn comments.
