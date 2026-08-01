const axios = require('axios');
const googleTrends = require('google-trends-api');
const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_KEY } = require('../config');
const { log } = require('../safe-action');
const Groq = require('groq-sdk');
const Parser = require('rss-parser');
const parser = new Parser();

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);


/**
 * Scout Google Trends
 */
async function scoutGoogleTrends() {
    log('+', 'Buscando tendencias en Google Trends...');
    try {
        const res = await googleTrends.dailyTrends({ geo: 'US' }); // US usually has the most tech news
        if (typeof res === 'string' && res.trim().startsWith('<')) {
            throw new Error('Google Trends bloqueó la solicitud temporalmente (retornó HTML).');
        }
        const data = JSON.parse(res);
        const trendingSearchesDays = data.default.trendingSearchesDays;
        
        let foundTrends = [];

        for (const day of trendingSearchesDays) {
            for (const search of day.trendingSearches) {
                const title = search.title.query;
                const articles = search.articles || [];
                const snippet = articles.length > 0 ? articles[0].snippet : '';
                
                foundTrends.push({
                    source: 'google_trends',
                    topic: title,
                    volume: parseInt((search.formattedTraffic || '0').replace(/[^0-9]/g, '')),
                    raw_payload: search
                });
            }
        }
        return foundTrends;
    } catch (err) {
        log('x', 'Error en Google Trends: ' + err.message);
        return [];
    }
}

/**
 * Scout NewsAPI (if available)
 */
async function scoutNewsAPI() {
    if (!process.env.NEWSAPI_KEY || process.env.NEWSAPI_KEY.includes('YOUR_')) {
        log('!', 'NEWSAPI_KEY no configurada. Omitiendo NewsAPI.');
        return [];
    }
    
    log('+', 'Buscando tendencias en NewsAPI...');
    try {
        const res = await axios.get(`https://newsapi.org/v2/top-headlines?country=us&apiKey=${process.env.NEWSAPI_KEY}`);
        const articles = res.data.articles || [];
        
        return articles.slice(0, 10).map(article => ({
            source: 'news',
            topic: article.title,
            volume: 0,
            raw_payload: article
        }));
    } catch (err) {
        log('x', 'Error en NewsAPI: ' + err.message);
        return [];
    }
}

/**
 * Scout Google News RSS (Stable Fallback)
 */
async function scoutGoogleNewsRSS() {
    log('+', 'Buscando tendencias en Google News RSS...');
    try {
        const feed = await parser.parseURL('https://news.google.com/rss?hl=es-US&gl=US&ceid=US:es-419');
        return feed.items.slice(0, 15).map(item => ({
            source: 'google_news_rss',
            topic: item.title,
            volume: 50000, // Estimated baseline
            raw_payload: item
        }));
    } catch (err) {
        log('x', 'Error en Google News RSS: ' + err.message);
        return [];
    }
}

/**
 * Scout Reddit (Viral alternative to Twitter)
 */
async function scoutRedditTrends() {
    log('+', 'Buscando tendencias virales en Reddit (/r/popular)...');
    try {
        const res = await axios.get('https://www.reddit.com/r/popular/top.json?limit=10&t=day', {
            headers: { 'User-Agent': 'AlmaniqBot/1.0 (Windows NT 10.0; Win64; x64)' }
        });
        const posts = res.data.data.children || [];
        
        return posts.map(post => ({
            source: 'reddit',
            topic: post.data.title,
            volume: post.data.ups || 0,
            raw_payload: { description: post.data.selftext || '' }
        }));
    } catch (err) {
        log('x', 'Error en Reddit: ' + err.message);
        return [];
    }
}

/**
 * Evaluate and curate trend with Groq
 */
async function curateTrendWithGroq(topic, rawPayload) {
    if (!process.env.GROQ_API_KEY) return null;
    
    try {
        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
        const summary = rawPayload?.articles?.[0]?.snippet || rawPayload?.description || '';
        
        const prompt = `Actúa como editor en jefe de un canal de curiosidades, historia y contenido viral (Almaniq).
Evalúa esta noticia/tendencia: "${topic}"
Contexto: "${summary}"

Responde SOLO en formato JSON con la siguiente estructura, sin texto adicional ni backticks de markdown:
{
  "editorial_angle": "Un enfoque único o perspectiva interesante para un video sobre esto",
  "safety_flag": true, 
  "safety_reason": "CRÍTICO: Si la noticia menciona muertes, desastres naturales, accidentes, guerras, violencia, tragedias de figuras públicas o política extremadamente divisiva, pon true y explica por qué. Almaniq es de ENTRETENIMIENTO. Si es 100% seguro (tecnología, curiosidad, cine, ciencia, farándula sana), pon false y deja esto vacío.",
  "originality_score": 0.0 // REEMPLAZA ESTE 0.0 POR UN NÚMERO DECIMAL DEL 1.0 AL 10.0 BASADO EN QUÉ TAN VIRAL Y FASCINANTE ES
}
`;
        const completion = await groq.chat.completions.create({
            messages: [{ role: 'user', content: prompt }],
            model: 'llama-3.3-70b-versatile',
            temperature: 0.3,
            max_tokens: 300,
        });
        
        const resultText = completion.choices[0]?.message?.content?.trim() || '{}';
        // Limpiar backticks si Groq los incluyó por error
        const cleanJson = resultText.replace(/```json/g, '').replace(/```/g, '').trim();
        return JSON.parse(cleanJson);
    } catch (err) {
        log('x', 'Error curando con Groq: ' + err.message);
        return null;
    }
}

/**
 * Execute Scout and save to DB
 */
async function runScout() {
    log('+', 'Iniciando Trend Scout completo...');
    
    const googleTrendsData = await scoutGoogleTrends();
    const newsApiData = await scoutNewsAPI();
    const rssData = await scoutGoogleNewsRSS();
    const redditData = await scoutRedditTrends();
    
    const allTrends = [...googleTrendsData, ...newsApiData, ...rssData, ...redditData];
    log('+', `Se encontraron ${allTrends.length} tendencias brutas.`);
    
    let processedCount = 0;
    
    for (const trend of allTrends) {
        // Verificar si ya existe
        const { data: existing } = await supabase
            .from('trends')
            .select('id')
            .eq('topic', trend.topic)
            .single();
            
        if (existing) continue; // Ya procesamos esto hoy
        
        // Insertar en trends
        const { data: insertedTrend, error: insertError } = await supabase
            .from('trends')
            .insert([{
                source: trend.source,
                topic: trend.topic,
                volume: trend.volume,
                raw_payload: trend.raw_payload,
                status: 'pending'
            }])
            .select()
            .single();
            
        if (insertError || !insertedTrend) {
            log('x', 'Error insertando tendencia: ' + (insertError?.message || ''));
            continue;
        }
        
        // Curaduría
        const curation = await curateTrendWithGroq(trend.topic, trend.raw_payload);
        if (curation) {
            await supabase.from('trend_curation').insert([{
                trend_id: insertedTrend.id,
                editorial_angle: curation.editorial_angle,
                safety_flag: curation.safety_flag,
                safety_reason: curation.safety_reason,
                originality_score: curation.originality_score
            }]);
            
            // Auto-aprobar si es seguro y tiene buen score
            if (!curation.safety_flag && curation.originality_score >= 7.0) {
                await supabase.from('trends').update({ status: 'approved' }).eq('id', insertedTrend.id);
            } else if (curation.safety_flag) {
                await supabase.from('trends').update({ status: 'rejected' }).eq('id', insertedTrend.id);
            } else {
                await supabase.from('trends').update({ status: 'rejected' }).eq('id', insertedTrend.id);
            }
        }
        processedCount++;
    }
    
    log('+', `Trend Scout finalizado. Nuevas tendencias procesadas: ${processedCount}`);
    return processedCount;
}

/**
 * Return approved trends for the bot command
 */
async function getTodayTrendsReport() {
    try {
        const { data: approvedTrends } = await supabase
            .from('trend_curation')
            .select('*, trends(*)')
            .eq('safety_flag', false)
            .gte('originality_score', 7.0);
            
        // Filtrar solo las que tienen trends asociado y están approved
        return (approvedTrends || []).filter(c => c.trends && c.trends.status === 'approved');
    } catch (error) {
        console.error('Error in getTodayTrendsReport:', error);
        return [];
    }
}

module.exports = {
    getTodayTrendsReport,
    runScout
};
