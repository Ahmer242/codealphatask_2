// We use native fetch to create the tracker to avoid strict SDK initialization requirements
// when testing locally without full credentials.

/**
 * Creates a Safepay Tracker ID for the checkout session.
 */
export async function createTracker(amount: number, currency: string = 'PKR', paymentMethod?: string) {
  try {
    const environment = (process.env.SAFEPAY_ENVIRONMENT || 'sandbox') as 'sandbox' | 'production';
    const apiKey = process.env.NEXT_PUBLIC_SAFEPAY_API_KEY || '';
    
    if (!apiKey) {
      throw new Error("Missing NEXT_PUBLIC_SAFEPAY_API_KEY in environment variables");
    }

    const baseUrl = environment === 'production' 
      ? 'https://api.getsafepay.com' 
      : 'https://sandbox.api.getsafepay.com';
      
    const response = await fetch(`${baseUrl}/order/v1/init`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client: apiKey,
        amount: amount,
        currency: currency,
        environment: environment,
      }),
    });

    const json = await response.json();
    
    console.log('=== SAFEPAY API RESPONSE ===');
    console.log('Status:', response.status);
    console.log('Full Response:', JSON.stringify(json, null, 2));
    console.log('===========================');
    
    if (json.data && json.data.token) {
      console.log('Tracker token:', json.data.token);
      return json.data.token;
    }
    
    throw new Error(json.message || 'Failed to create Safepay tracker');
  } catch (error) {
    console.error('Safepay Error:', error);
    throw error;
  }
}
