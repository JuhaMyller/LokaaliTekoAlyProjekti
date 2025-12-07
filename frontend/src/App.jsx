import React from "react";
import { useState, useEffect, useRef } from "react";
import { v4 as uuidv4 } from "uuid";

function App() {
  const [messages, setMessages] = useState(() => {
    const saved = localStorage.getItem("messages");
    return saved ? JSON.parse(saved) : [];
    });
  
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const [error, setError] = useState("");
  const [showFeedback, setShowFeedback] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [toast, setToast] = useState("");
  const [sessionId, setSessionId] = useState("");
  
  const normalizeText = (text) => text.replace(/[\s\-_.]/g, "").toUpperCase();

  useEffect(() => {

    // Tarkista onko sessionId jo olemassa
    let existing = sessionStorage.getItem("sessionId");

    // Jos ei ole → luo uusi UUID
    if (!existing) {
      existing = uuidv4();
      sessionStorage.setItem("sessionId", existing);
    }


    // Päivitä Reactin state
    setSessionId(existing);
  }, []);

  // Tallenna viestit localStorageen aina kun messages muuttuu
  useEffect(() => {
  localStorage.setItem("messages", JSON.stringify(messages));
  }, [messages]);


  //Vierittää keskustelunäkymän automaattisesti viimeiseen viestiin
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };


  // useEffect varmistaa, että aina kun viestilista (messages) muuttuu,
  // näkymä vieritetään automaattisesti alas uuteen viestiin.
  useEffect(scrollToBottom, [messages]);


  // Lisää uuden viestin tilaan (messages)
  // Luo viestille uniikin id:n, liittää aikaleiman ja yhdistää sen olemassa olevaan listaan.
  const addMessages = (message) => {
    const now = new Date();
    const timestamp = `${now.getHours()}.${String(now.getMinutes()).padStart(2, "0")}`;
    setMessages((prev) => [
      ...prev,
      { id: Date.now() + Math.random(), ...message, timestamp, },
    ]);
  };

  // Tarkistaa sisältääkö käyttäjän syöte arkaluonteisia tietoja
  const containsSensitiveData = (text) => {
    const normalized = normalizeText(text);

    // Henkilötunnuksen tiukka ja löysempi tunnistus
    const socPattern = /\d{6}[+\-A]\d{3}[0-9A-Y]/;
    const socLoosePattern = /\d{6}\d{3}[0-9A-Y]/;

    // Sähköpostin ja puhelinnumeron tunnistus
    const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
    const phonePattern = /(?:\+358|0)\d{9,}/;

    // Palauttaa true jos jokin ehto täyttyy
    return (
      socPattern.test(normalized) ||
      socLoosePattern.test(normalized) ||
      phonePattern.test(normalized) ||
      emailPattern.test(text)
    );
  };

  // Lähettää käyttäjän viestin palvelimelle ja käsittelee vastauksen
  const sendMessage = async () =>{
    const userText = inputValue.trim();
    if(userText === "") return;

    if(containsSensitiveData(inputValue)){
      setError("⚠️ Älä kirjoita henkilötietoja, sähköpostiosoitetta tai puhelinnumeroa.");
      return;
    }

    // Nollataan mahdollinen virheviesti
    setError("");

    // Lisätään käyttäjän viesti viestilistaan
    addMessages({ content: userText, isUser: true });
    setInputValue("");
    setIsLoading(true);

    try {
      // Lähetetään viesti backendille POST-pyynnönä
      
    const response = await fetch("http://localhost:8000/api/llm/query",{
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ question: userText, session_id: sessionId }),
      
    });

    // Jos vastaus ei ole OK, heitetään virhe
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(errorText || `HTTP ${response.status}`);
    }

    const data = await response.json();
    
    // Lisätään tekoälyn vastaus viestilistaan
    addMessages({ content: data.answer, isUser: false });
  } catch (error) {
    console.error("Virhe LLM-kyselyssä:", error);
    // Jos pyyntö epäonnistuu, lisätään virheilmoitus keskusteluun
    addMessages({content: "⚠️ En saanut vastausta palvelimelta.", isUser: false});
  } finally {
    setIsLoading(false);
  }

  };

  // Funktio, joka nollaa käynnissä olevan keskustelun sekä frontendistä että backendistä
  const resetConversation = async () => {

    // Jos viestejä ei ole, ei tehdä mitään (turha kutsua tyhjää keskustelua nollattavaksi)
    if(messages.length === 0) return;

    try {
      // Kutsutaan backendin reset-endpointia, joka nollaa LLM-istunnon palvelimella
      await fetch (`http://localhost:8000/api/llm/reset?session_id=${sessionId}`,{
        method: "GET",
      });

      // Luodaan uusi sessionId keskustelulle
      const newId = uuidv4();
      sessionStorage.setItem("sessionId", newId);
      setSessionId(newId);

      // Tyhjennetään viestit käyttöliittymästä
      setMessages([]);

      // Poistetaan tallennetut viestit myös localStoragesta
      localStorage.removeItem("messages");

    
    } catch (error) {
      console.error("Virhe keskustelun nollaamisessa:", error);
    }
  };

  // Funktio palautteen lähettämiseen backendille
  const sendFeedback = async () => {
    // Otetaan tekstikentän sisältö ja varmistetaan ettei se ole pelkkää tyhjää
    const text = feedbackText.trim();
    if(text === "") return;

    try {
      // Lähetetään palaute backendille query-parametrina
    const response = await fetch(
      `http://localhost:8000/api/feedback?message=${encodeURIComponent(text)}`,
      {
        method: "POST",
        headers: {
          "Accept": "application/json",
        },
      }
    );

    // Jos palvelin vastaa virheellä, heitetään poikkeus
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(errorText || `HTTP ${response.status}`);
    }

    // Tyhjennetään palaute-tekstikenttä ja suljetaan modal
    setFeedbackText("");
    setShowFeedback(false);

    // Näytetään käyttäjälle onnistumisilmoitus (toast)
    setToast("Kiitos palautteestasi! 😊");
    setTimeout(() => setToast(""), 3000);

    } catch (error) {
    // Virhelokitus ja ilmoitus käyttäjälle, jos lähetys epäonnistuu
    console.error("Virhe palautteen lähetyksessä:", error);
    alert("Palautteen lähetys epäonnistui. Yritä uudelleen.");
    }
  }

  // Käsittelee näppäimistön painallukset syötekentässä
  const handleKeyPress = (e) => {
    // Tarkistetaan, painettiinko Enter-näppäintä ilman Shift-näppäintä
    if (e.key === "Enter" && !e.shiftKey) {
      // Estetään oletustoiminto (rivinvaihto tekstikentässä)
      e.preventDefault();
      // Lähetetään viesti kutsumalla sendMessage-funktiota
      sendMessage();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-neutral-900 via-gray-900 to-neutral-800 flex flex-col items-center justify-center p-4 gap-8">

      {toast && (
      <div className="fixed top-10 left-1/2 -translate-x-1/2 z-[9999]">
        <div className="bg-green-600/90 text-white px-6 py-3 rounded-xl shadow-2xl text-lg backdrop-blur-sm pointer-events-auto animate-fade-in">
          {toast}
        </div>
      </div>
      )}

      <h1 className="text-6xl sm:text-7xl font-light text-gray-200 text-center">
        Chat
      </h1>
      <div className={`flex items-center gap 2 px-4 py-1.5 rounded-full text-sm font-semibold shadow-md border transition duration-200 ${isLoading ? "bg-[#E1007A]/20 border border-[#E1007]/30 text-pink-200"  :
        "bg-[#E1007A]/20 border border-[#E1007]/30 text-pink-200"
      }`}>
        {isLoading ? "⏳ Odotetaan vastausta..." : "🟢 AI valmis"}
      </div>
      <div className="w-full max-w-2xl bg-gradient-to-r from-gray-800/90 to-gray-700/90 backdrop-blur-md border border-gray-600 rounded-3xl p-6 shadow-2xl">
      <button className="absolute top-4 left-4 px-3 py-1.5 bg-[#8B3DFF] hover:bg-[#762ed8] text-white text-xs font-semibold
      rounded-full shadow-md border border-gray-600 transition" onClick={() => setShowDeleteConfirm(true)}>
        🗑️ Poista keskustelu
      </button>
      <button className="absolute top-4 right-4 px-3 py-1 bg-[#E1007A] hover:bg-[#c9006a] text-white text-xs font-semibold rounded-full shadow-md transition border border-gray-600"
      onClick={() => setShowFeedback(true)}>
        ⭐ Palaute
      </button>
        <div className="h-[32rem] overflow-y-auto border-b boprder-gray-600 mb-6 p-4 bg-gradient-to-b from-gray-900/50 to-gray-800-50 rounded-2xl">
          {messages.length === 0 && (
            <div className="text-center text-gray-400 mt-20">
              👋 Aloita keskustelu kirjoittamalla viesti alla olevaan kenttään.
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.isUser ? "items-start" : "items-end"}`}
            >
              <div className={`p-3 m-2 rounded-2xl break-words whitespace-pre-wrap overflow-hidden ${
                    msg.isUser
                      ? "w-[60%] bg-[#E1007A]/40 text-white"
                      : "w-[80%] bg-gray-600/40 text-gray-100"
                  }`}
                >
                  {msg.content}
              </div>
              <div className={`text-xs text-gray-400 mb-2 ${msg.isUser ? "ml-4 text-left" : "mr-4 text-right"}`}>
                {msg.timestamp}
              </div>
          </div>
          ))}
          
          <div ref={messagesEndRef}></div>
        </div>
        <div className="flex flex-col items-center gap-4 w-full mx-auto mt-4">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              if (error && !containsSensitiveData(e.target.value)) setError("");
            }}
            onKeyDown={handleKeyPress}
            placeholder="Kirjoita viesti..."
            className="w-full px-4 py-3 bg-gray-700/80 border border-gray-600 rounded-2xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:shadow-xl focus:shadow-sky-400/80 focus:ring-sky-500 transition duration-400 disabled:opacity-50 disabled:cursor-not-allowed"
          />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            onClick={sendMessage}
            disabled={isLoading}
            className="w-full px-4 py-3 bg-[#E1007A] hover:bg-[#c9006a] border border-gray-600 rounded-2xl text-white font-semibold shadow-md hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#E1007A]/50 transition duration-200"
          >
            Lähetä viesti
          </button>
        </div>
      </div>
      {showFeedback && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="relative bg-gray-800/95 border border-gray-600 p-6 rounded-2xl shadow-2xl w-full max-w-md text-gray-200">
          <button onClick={() => {setFeedbackText(""), setShowFeedback(false)}} className="absolute top-3 right-3 text-gray-300 hover:text-white hover:scale-110 transition-all duration-200 text-xl">
            ✖
          </button>
          <h2 className="text-2xl font-light mb-4 text-center">Anna palautetta</h2>
          <textarea
            value={feedbackText}
            onChange={(e) => setFeedbackText(e.target.value)} className="w-full h-32 p-3 bg-gray-700/70 border border-gray-600 rounded-xl 
            text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#E1007A]/50" 
            placeholder="Kirjoita palautteesi tähän..."/>

            <button className="w-full mt-4 px-4 py-2 bg-[#E1007A]  hover:bg-[#c9006a] text-white font-semibold  rounded-xl  shadow-md  hover:shadow-lg  border border-gray-600 transition  duration-200"
            onClick={() => {sendFeedback(), setShowFeedback(false);}}>
            Lähetä
            </button>
          </div>
        </div>
          )}
      {showDeleteConfirm && (
         <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="relative bg-gray-800/95 border border-gray-600 p-6 rounded-2xl shadow-2xl w-full max-w-sm text-gray-200">
            <button
              onClick={() => setShowDeleteConfirm(false)}
              className="absolute top-3 right-3 text-gray-300 hover:text-white hover:scale-110 transition-all duration-200 text-xl">
                ✖
            </button>

            <h2 className="text-xl font-light mb-4 text-center">Poistetaanko keskustelu?</h2>
              <p className="text-gray-400 text-sm mb-6 text-center">
               Tämä poistaa koko keskustelun pysyvästi.
              </p>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  resetConversation();
                  setShowDeleteConfirm(false);
                }}
              className="flex-1 px-4 py-2 bg-red-600/80 hover:bg-red-600 text-white font-semibold rounded-xl transition">
                Poista
              </button>

              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 px-4 py-2 bg-gray-600/60 hover:bg-gray-600 text-white font-semibold rounded-xl transition">
                  Peruuta
             </button>
            </div>

          </div>
         </div>
          )}
    </div>
  );
}

export default App;