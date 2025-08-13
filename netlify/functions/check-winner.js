// /.netlify/functions/check-winner.js
// Verificar si un email ya participó en la ruleta (control robusto)

exports.handler = async (event, context) => {
    // Configurar CORS
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Content-Type': 'application/json'
    };

    // Manejar preflight OPTIONS request
    if (event.httpMethod === 'OPTIONS') {
        return {
            statusCode: 200,
            headers,
            body: ''
        };
    }

    // Solo permitir POST requests
    if (event.httpMethod !== 'POST') {
        return {
            statusCode: 405,
            headers,
            body: JSON.stringify({ error: 'Method not allowed' })
        };
    }

    try {
        console.log('🔍 Verificando participación en HubSpot...');

        // Obtener email del request body
        const { email } = JSON.parse(event.body);
        
        if (!email) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ 
                    error: 'Email es requerido',
                    canPlay: true // fail-safe
                })
            };
        }

        // Obtener access token de variables de entorno
        const HUBSPOT_ACCESS_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN;
        
        if (!HUBSPOT_ACCESS_TOKEN) {
            console.error('❌ HubSpot access token no configurado');
            return {
                statusCode: 500,
                headers,
                body: JSON.stringify({ 
                    error: 'Configuración de servidor incompleta',
                    canPlay: true // fail-safe: permitir jugar si hay error de config
                })
            };
        }

        // Buscar contacto por email en HubSpot
        const searchUrl = 'https://api.hubapi.com/crm/v3/objects/contacts/search';
        
        const searchResponse = await fetch(searchUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                filterGroups: [{
                    filters: [{
                        propertyName: 'email',
                        operator: 'EQ',
                        value: email.toLowerCase().trim()
                    }]
                }],
                properties: [
                    'email', 
                    'premio_poli_ruleta', 
                    'participo_ruleta_poli', // ⭐ CAMPO CLAVE DE CONTROL
                    'fecha_premio_poli', 
                    'firstname', 
                    'lastname',
                    'estado_ruleta'
                ],
                limit: 1
            })
        });

        if (!searchResponse.ok) {
            console.error('❌ Error consultando HubSpot API:', searchResponse.status);
            return {
                statusCode: 500,
                headers,
                body: JSON.stringify({ 
                    error: 'Error consultando base de datos',
                    canPlay: true // fail-safe
                })
            };
        }

        const searchData = await searchResponse.json();
        const contacts = searchData.results;

        // Si no existe el contacto, puede participar
        if (contacts.length === 0) {
            console.log('✅ Email no encontrado en HubSpot - puede participar');
            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({
                    hasParticipated: false,
                    hasWon: false,
                    canPlay: true,
                    isNewContact: true,
                    message: 'Email no registrado, puede participar'
                })
            };
        }

        // Contacto existe, verificar si ya participó
        const contact = contacts[0];
        const properties = contact.properties;
        
        // ⭐ VERIFICACIÓN PRINCIPAL: ¿Ya participó en la ruleta?
        const hasParticipated = properties.participo_ruleta_poli === 'true';
        
        if (hasParticipated) {
            const prize = properties.premio_poli_ruleta;
            
            console.log(`🚫 Email ya participó anteriormente: ${prize || 'Sin premio registrado'}`);
            
            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({
                    hasParticipated: true,
                    hasWon: true,
                    canPlay: false,
                    prize: prize || 'Premio anterior',
                    date: properties.fecha_premio_poli,
                    contactName: `${properties.firstname || ''} ${properties.lastname || ''}`.trim(),
                    message: 'Este email ya participó en la ruleta anteriormente'
                })
            };
        }

        // Contacto existe pero NO ha participado - puede jugar
        console.log('✅ Contacto existe pero no ha participado - puede jugar');
        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                hasParticipated: false,
                hasWon: false,
                canPlay: true,
                isExistingContact: true,
                contactId: contact.id,
                message: 'Contacto existente, puede participar por primera vez'
            })
        };

    } catch (error) {
        console.error('❌ Error en check-winner function:', error);
        
        // Fail-safe: en caso de cualquier error, permitir participar
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({
                hasParticipated: false,
                hasWon: false,
                canPlay: true,
                error: 'Error en verificación, permitiendo participar',
                message: 'Error del servidor, procediendo con precaución'
            })
        };
    }
};