import React, { useState, useMemo, useEffect } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  Users, 
  DollarSign, 
  AlertTriangle, 
  Info,
  Calendar,
  Activity,
  Sparkles,
  Loader2,
  FileText,
  Zap
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  LineChart,
  Line,
  ReferenceLine,
  Legend
} from 'recharts';

const Card = ({ children, className = "" }) => (
  <div className={`bg-white rounded-xl shadow-sm border border-gray-200 ${className}`}>
    {children}
  </div>
);

const TooltipLabel = ({ label, text }) => (
  <div className="group relative flex items-center gap-1 cursor-help">
    <span className="text-sm font-medium text-gray-700">{label}</span>
    <Info className="w-3 h-3 text-gray-400" />
    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
      {text}
    </div>
  </div>
);

const MetricCard = ({ title, value, subValue, type = "neutral", icon: Icon }) => {
  const colors = {
    positive: "text-emerald-600 bg-emerald-50",
    negative: "text-rose-600 bg-rose-50",
    neutral: "text-indigo-600 bg-indigo-50",
    warning: "text-amber-600 bg-amber-50"
  };

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-gray-500 mb-1">{title}</p>
          <h3 className="text-2xl font-bold text-gray-900">{value}</h3>
          {subValue && <p className={`text-sm mt-1 ${
            type === 'positive' ? 'text-emerald-600' : 
            type === 'negative' ? 'text-rose-600' : 'text-gray-500'
          }`}>{subValue}</p>}
        </div>
        <div className={`p-2 rounded-lg ${colors[type]}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </Card>
  );
};

export default function NrrModeler() {
  // --- STATE ---
  const [timeframe, setTimeframe] = useState('annual'); // 'annual' | 'monthly'
  
  // Baseline Inputs
  const [currentRevenue, setCurrentRevenue] = useState(5000000); // ARR or MRR
  const [customerCount, setCustomerCount] = useState(2500);
  const [baselineChurn, setBaselineChurn] = useState(10); // %

  // Scenario Inputs
  const [priceIncrease, setPriceIncrease] = useState(15); // %
  const [priceSensitivity, setPriceSensitivity] = useState(0.4); // Elasticity coefficient
  const [sleepingDogs, setSleepingDogs] = useState(2.0); // % Inactive users waking up
  
  // Gemini State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [geminiError, setGeminiError] = useState(null);
  
  // --- CALCULATIONS ---
  
  const results = useMemo(() => {
    // 1. Calculate Baselines
    const currentArpu = currentRevenue / customerCount;
    
    // 2. New Economics
    const newArpu = currentArpu * (1 + (priceIncrease / 100));
    
    // 3. Churn Impact Logic
    // Additional Churn = (Price Increase % * Sensitivity)
    // Example: 15% increase * 0.5 sensitivity = 7.5% EXTRA churn
    const elasticityChurnImpact = priceIncrease * priceSensitivity;
    
    // Total Projected Churn = Baseline + Elasticity Impact + Sleeping Dogs
    // We cap it at 100% just in case
    const projectedChurnRate = Math.min(100, baselineChurn + elasticityChurnImpact + sleepingDogs);
    
    const churnDelta = projectedChurnRate - baselineChurn;
    
    // 4. Outcomes
    const retainedCustomersPct = 1 - (projectedChurnRate / 100);
    const retainedCustomerCount = Math.floor(customerCount * retainedCustomersPct);
    const churnedCustomerCount = customerCount - retainedCustomerCount;
    
    const newRevenue = retainedCustomerCount * newArpu;
    const revenueDelta = newRevenue - currentRevenue;
    
    // NRR Calculation (Cohort basis)
    // (Value of retained customers at new price) / (Value of original cohort at old price)
    const nrr = (newRevenue / currentRevenue) * 100;
    
    return {
      currentArpu,
      newArpu,
      projectedChurnRate,
      churnDelta,
      retainedCustomerCount,
      churnedCustomerCount,
      newRevenue,
      revenueDelta,
      nrr,
      elasticityChurnImpact
    };
  }, [currentRevenue, customerCount, baselineChurn, priceIncrease, priceSensitivity, sleepingDogs]);

  // --- SENSITIVITY ANALYSIS GENERATOR ---
  // Generates data for the chart to show the "Efficient Frontier"
  const sensitivityData = useMemo(() => {
    const data = [];
    // Test price increases from 0% to 50%
    for (let i = 0; i <= 50; i+=2) {
      const sensitivityChurn = i * priceSensitivity;
      const totalChurn = Math.min(100, baselineChurn + sensitivityChurn + sleepingDogs);
      const retentionPct = 1 - (totalChurn / 100);
      const arpuFactor = 1 + (i / 100);
      
      const projectedRev = currentRevenue * retentionPct * arpuFactor;
      
      data.push({
        increase: i,
        revenue: projectedRev,
        churn: totalChurn,
        baselineRevenue: currentRevenue
      });
    }
    return data;
  }, [currentRevenue, baselineChurn, priceSensitivity, sleepingDogs]);

  // --- SOLVER ---
  const solveOptimalPrice = () => {
    let maxRev = -1;
    let bestIncrease = 0;

    // Search space: 0% to 100% increase
    for (let i = 0; i <= 100; i++) {
      const sensitivityChurn = i * priceSensitivity;
      const totalChurn = Math.min(100, baselineChurn + sensitivityChurn + sleepingDogs);
      const retentionPct = 1 - (totalChurn / 100);
      const arpuFactor = 1 + (i / 100);
      
      // Revenue = (Customers * Retention) * (ARPU * Increase)
      const projectedRev = currentRevenue * retentionPct * arpuFactor;
      
      if (projectedRev > maxRev) {
        maxRev = projectedRev;
        bestIncrease = i;
      }
    }
    setPriceIncrease(bestIncrease);
  };

  // Format Helpers
  const formatMoney = (val) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(val);
  const formatPct = (val) => `${val.toFixed(1)}%`;

  // --- GEMINI INTEGRATION ---
  const callGeminiAnalysis = async () => {
    setIsAnalyzing(true);
    setGeminiError(null);
    setAnalysisResult(null);

    const apiKey = ""; // Set by environment
    const systemInstruction = "You are a Chief Pricing Officer for a B2B SaaS company. You are analyzing a proposed price increase scenario. Be concise, strategic, and direct.";
    
    const prompt = `
      Analyze this pricing scenario for a Design SaaS tool:
      
      CONTEXT:
      - Current Revenue: ${formatMoney(currentRevenue)} (${timeframe})
      - Customer Count: ${customerCount}
      - Proposed Price Increase: ${priceIncrease}%
      
      IMPACT PROJECTION:
      - Baseline Churn: ${baselineChurn}%
      - Projected Total Churn: ${results.projectedChurnRate.toFixed(1)}% (Delta: +${results.churnDelta.toFixed(1)}%)
      - "Sleeping Dog" Risk (Inactive users waking up): ${sleepingDogs}%
      - Projected NRR: ${results.nrr.toFixed(1)}%
      - Net Revenue Impact: ${results.revenueDelta > 0 ? '+' : ''}${formatMoney(results.revenueDelta)}

      Please provide:
      1. A "Risk Verdict" (Safe, Moderate Risk, or Dangerous).
      2. 3 bullet points explaining the specific risks of this churn vs price trade-off.
      3. 2 actionable mitigation strategies to reduce the specific projected churn.
      4. A very brief (1-2 sentences) empathetic opening for the price increase email to customers.
    `;

    try {
      let attempts = 0;
      let success = false;
      let data = null;

      while (!success && attempts < 3) {
        try {
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                systemInstruction: { parts: [{ text: systemInstruction }] }
              })
            }
          );

          if (!response.ok) throw new Error(`API Error: ${response.status}`);
          data = await response.json();
          success = true;
        } catch (err) {
          attempts++;
          if (attempts >= 3) throw err;
          await new Promise(r => setTimeout(r, 1000 * Math.pow(2, attempts))); // Exponential backoff
        }
      }

      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        setAnalysisResult(text);
      } else {
        throw new Error("No analysis generated");
      }

    } catch (err) {
      setGeminiError("Failed to generate analysis. Please try again.");
      console.error(err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* HEADER */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Price Increase & NRR Modeler</h1>
            <p className="text-gray-500">Simulate the trade-off between higher ACV and increased churn.</p>
          </div>
          
          {/* Timeframe Toggle */}
          <div className="bg-white p-1 rounded-lg border border-gray-200 inline-flex shadow-sm">
            <button
              onClick={() => { setTimeframe('monthly'); setBaselineChurn(2); }}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                timeframe === 'monthly' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => { setTimeframe('annual'); setBaselineChurn(10); }}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                timeframe === 'annual' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              Annual
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* LEFT COLUMN: CONTROLS */}
          <div className="lg:col-span-4 space-y-6">
            
            {/* Base Metrics */}
            <Card className="p-6 space-y-6">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Users className="w-5 h-5 text-gray-400" />
                Baseline Metrics
              </h2>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Current {timeframe === 'annual' ? 'ARR' : 'MRR'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-gray-500">$</span>
                    <input
                      type="number"
                      value={currentRevenue}
                      onChange={(e) => setCurrentRevenue(Number(e.target.value))}
                      className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-md focus:ring-indigo-500 focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Total Customers</label>
                  <input
                    type="number"
                    value={customerCount}
                    onChange={(e) => setCustomerCount(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-indigo-500 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Baseline Churn Rate (%)</label>
                  <div className="flex items-center gap-4">
                    <input
                      type="range"
                      min="0"
                      max="30"
                      step="0.1"
                      value={baselineChurn}
                      onChange={(e) => setBaselineChurn(Number(e.target.value))}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                    <span className="w-16 text-right font-mono text-sm">{baselineChurn}%</span>
                  </div>
                </div>
              </div>
            </Card>

            {/* Impact Variables */}
            <Card className="p-6 space-y-6 border-indigo-100 bg-indigo-50/30">
              <h2 className="text-lg font-semibold flex items-center gap-2 text-indigo-900">
                <Activity className="w-5 h-5 text-indigo-500" />
                Scenario Variables
              </h2>

              <div className="space-y-6">
                
                {/* Price Increase Slider */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-sm font-bold text-gray-900">Target Price Increase</label>
                    <button 
                      onClick={solveOptimalPrice}
                      className="text-xs bg-white border border-indigo-200 text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded shadow-sm transition-colors flex items-center gap-1 font-medium"
                    >
                      <Zap className="w-3 h-3" />
                      Auto-Maximize
                    </button>
                  </div>
                  <div className="flex items-center gap-4">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={priceIncrease}
                      onChange={(e) => setPriceIncrease(Number(e.target.value))}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                    <span className="w-16 text-right font-bold text-indigo-600">{priceIncrease}%</span>
                  </div>
                </div>

                <hr className="border-gray-200" />

                {/* Sensitivity */}
                <div>
                  <TooltipLabel 
                    label="Price Sensitivity (Elasticity)" 
                    text="For every 1% you raise the price, how much ADDITIONAL churn occurs? 0.5 means a 10% price hike adds 5% churn."
                  />
                  <div className="flex items-center gap-4 mt-2">
                    <input
                      type="range"
                      min="0"
                      max="2.0"
                      step="0.1"
                      value={priceSensitivity}
                      onChange={(e) => setPriceSensitivity(Number(e.target.value))}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-rose-500"
                    />
                    <span className="w-16 text-right font-mono text-sm">{priceSensitivity}x</span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Adds <span className="font-semibold text-rose-600">+{results.elasticityChurnImpact.toFixed(1)}%</span> churn
                  </p>
                </div>

                {/* Sleeping Dogs */}
                <div>
                  <TooltipLabel 
                    label="'Sleeping Dog' Churn" 
                    text="Percentage of low-usage customers who will churn simply because the notification email reminds them they are subscribed, regardless of the price amount."
                  />
                  <div className="flex items-center gap-4 mt-2">
                    <input
                      type="range"
                      min="0"
                      max="10"
                      step="0.1"
                      value={sleepingDogs}
                      onChange={(e) => setSleepingDogs(Number(e.target.value))}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="w-16 text-right font-mono text-sm">{sleepingDogs}%</span>
                  </div>
                </div>

              </div>
            </Card>
          </div>

          {/* RIGHT COLUMN: DASHBOARD */}
          <div className="lg:col-span-8 space-y-6">
            
            {/* Top Level Stats */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard 
                title="Projected NRR" 
                value={formatPct(results.nrr)}
                subValue={results.nrr > 100 ? "Revenue Positive" : "Revenue Negative"}
                type={results.nrr >= 100 ? "positive" : "negative"}
                icon={TrendingUp}
              />
              <MetricCard 
                title="Revenue Impact" 
                value={formatMoney(results.revenueDelta)}
                subValue={results.revenueDelta > 0 ? "Net Gain" : "Net Loss"}
                type={results.revenueDelta >= 0 ? "positive" : "negative"}
                icon={DollarSign}
              />
              <MetricCard 
                title="Total Churn Rate" 
                value={formatPct(results.projectedChurnRate)}
                subValue={`+${formatPct(results.churnDelta)} Increase`}
                type="negative"
                icon={AlertTriangle}
              />
              <MetricCard 
                title="Lost Customers" 
                value={results.churnedCustomerCount}
                subValue="Logos Churned"
                type="warning"
                icon={Users}
              />
            </div>

            {/* Main Visuals */}
            <div className="grid grid-cols-1 gap-6">
              
              {/* Efficient Frontier Chart */}
              <Card className="p-6">
                <div className="mb-6">
                  <h3 className="text-lg font-bold text-gray-900">The Efficient Frontier</h3>
                  <p className="text-sm text-gray-500">
                    Find the peak. The green line shows projected revenue at different price increase percentages.
                  </p>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={sensitivityData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                      <XAxis 
                        dataKey="increase" 
                        label={{ value: 'Price Increase %', position: 'insideBottom', offset: -5 }} 
                        tickFormatter={(val) => `${val}%`}
                      />
                      <YAxis 
                        yAxisId="left"
                        tickFormatter={(val) => `$${(val/1000000).toFixed(1)}M`}
                        domain={['auto', 'auto']}
                      />
                      <YAxis 
                        yAxisId="right" 
                        orientation="right" 
                        tickFormatter={(val) => `${val}%`}
                        label={{ value: 'Churn %', angle: 90, position: 'insideRight' }}
                      />
                      <Tooltip 
                        labelFormatter={(label) => `Price Increase: ${label}%`}
                        formatter={(value, name) => [
                          name === 'Projected Revenue' ? formatMoney(value) : `${value.toFixed(1)}%`,
                          name
                        ]}
                      />
                      <Legend />
                      <ReferenceLine y={currentRevenue} yAxisId="left" stroke="#9ca3af" strokeDasharray="3 3" label="Current Rev" />
                      <ReferenceLine x={priceIncrease} yAxisId="left" stroke="#6366f1" label="Selected" />
                      
                      <Line 
                        yAxisId="left"
                        type="monotone" 
                        dataKey="revenue" 
                        stroke="#10b981" 
                        strokeWidth={3} 
                        name="Projected Revenue"
                        dot={false}
                      />
                      <Line 
                        yAxisId="right"
                        type="monotone" 
                        dataKey="churn" 
                        stroke="#f43f5e" 
                        strokeWidth={2} 
                        name="Projected Churn Rate"
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Waterfall Breakdown & Executive Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card className="p-6">
                  <h3 className="text-lg font-bold text-gray-900 mb-4">Revenue Composition</h3>
                  <div className="h-64 w-full">
                     <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={[
                        { name: 'Current', value: currentRevenue, fill: '#9ca3af' },
                        { name: 'Retained Base', value: results.newRevenue - (results.newRevenue - currentRevenue), fill: '#6366f1' },
                        { name: 'Price Lift', value: results.newRevenue - currentRevenue > 0 ? results.newRevenue - currentRevenue : 0, fill: '#10b981' },
                      ]}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="name" />
                        <YAxis tickFormatter={(val) => `$${(val/1000).toFixed(0)}k`} />
                        <Tooltip formatter={(value) => formatMoney(value)} />
                        <Bar dataKey="value" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card className="p-6 bg-gray-900 text-white flex flex-col justify-between">
                  <div>
                    <h3 className="text-lg font-bold mb-4">Executive Summary</h3>
                    <div className="space-y-4">
                      <div className="pb-4 border-b border-gray-700">
                        <p className="text-gray-400 text-sm">Decision Verdict</p>
                        <p className={`text-xl font-bold ${results.nrr > 100 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {results.nrr > 105 ? "Strongly Recommended" : 
                           results.nrr > 100 ? "Marginally Positive" : "High Risk - Negative ROI"}
                        </p>
                      </div>

                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-gray-400">Baseline Revenue</span>
                          <span>{formatMoney(currentRevenue)}</span>
                        </div>
                        <div className="flex justify-between text-rose-400">
                          <span>Lost Revenue (Churn)</span>
                          <span>- {formatMoney((results.churnedCustomerCount * results.currentArpu))}</span>
                        </div>
                        <div className="flex justify-between text-emerald-400">
                          <span>Gained Revenue (Expansion)</span>
                          <span>+ {formatMoney(results.newRevenue - (results.retainedCustomerCount * results.currentArpu))}</span>
                        </div>
                        <div className="pt-2 border-t border-gray-700 flex justify-between font-bold text-lg">
                          <span>Net Result</span>
                          <span className={results.revenueDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {results.revenueDelta > 0 ? '+' : ''}{formatMoney(results.revenueDelta)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  {/* Gemini Trigger Button */}
                  <div className="mt-6 pt-6 border-t border-gray-700">
                    <button 
                      onClick={callGeminiAnalysis}
                      disabled={isAnalyzing}
                      className="w-full py-3 px-4 bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 text-white font-semibold rounded-lg shadow-lg flex items-center justify-center gap-2 transition-all disabled:opacity-70 disabled:cursor-not-allowed"
                    >
                      {isAnalyzing ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Analyzing Scenario...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-5 h-5" />
                          Analyze Risks & Draft Email
                        </>
                      )}
                    </button>
                    <p className="text-xs text-gray-500 text-center mt-2">Powered by Gemini AI ✨</p>
                  </div>
                </Card>
              </div>

              {/* AI Analysis Result Section - Conditionally Rendered */}
              {geminiError && (
                <div className="bg-rose-50 text-rose-700 p-4 rounded-lg border border-rose-200">
                  <p>{geminiError}</p>
                </div>
              )}

              {analysisResult && (
                <Card className="p-6 border-indigo-200 shadow-md bg-white overflow-hidden relative">
                   <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500"></div>
                   <div className="flex items-center gap-2 mb-4">
                     <div className="p-2 bg-indigo-100 rounded-lg text-indigo-700">
                       <FileText className="w-5 h-5" />
                     </div>
                     <h3 className="text-lg font-bold text-gray-900">AI Strategic Report</h3>
                   </div>
                   
                   <div className="prose prose-indigo max-w-none text-sm text-gray-700">
                     <div className="whitespace-pre-wrap font-medium">{analysisResult}</div>
                   </div>
                </Card>
              )}

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}