import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import API_BASE_URL from '../config';

const TYPE_BADGES = {
  sell: { label: 'Sell', backgroundColor: '#e8f5e9', color: '#2e7d32' },
  donate: { label: 'Donate', backgroundColor: '#e3f2fd', color: '#1565c0' },
  exchange: { label: 'Exchange', backgroundColor: '#f3e5f5', color: '#7b1fa2' },
};

function getStatus(item) {
  if (item.quantity === 0) {
    return { label: 'Sold Out', backgroundColor: '#ffebee', color: '#c62828' };
  }
  if (item.orderCount > 0) {
    return { label: 'Partly Sold', backgroundColor: '#fff8e1', color: '#ef6c00' };
  }
  return { label: 'Available', backgroundColor: '#e8f5e9', color: '#2e7d32' };
}

function MyListings() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchListings = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        window.location.href = '/login';
        return;
      }

      try {
        const response = await fetch(`${API_BASE_URL}/api/items/mine`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.status === 401) {
          localStorage.removeItem('token');
          localStorage.removeItem('userId');
          window.location.href = '/login';
          return;
        }

        const data = await response.json().catch(() => []);
        if (!response.ok) {
          throw new Error(data.message || data.error || 'Failed to load your listings');
        }
        setItems(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Error fetching listings:', err);
        setError(err.message || 'Failed to load your listings. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchListings();
  }, []);

  if (loading) {
    return (
      <div className="page-background">
        <div className="page-header">
          <h1>🏷️ My Listings</h1>
          <p>Loading your listings...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-background">
      <div className="page-header">
        <h1>🏷️ My Listings</h1>
        <p>Track whether your items are available, partly sold, or sold out — and who ordered them</p>
      </div>

      <div className="content-wrapper">
        {error && <div className="error-message">{error}</div>}

        {!error && items.length === 0 && (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <p style={{ fontSize: '1.1rem', color: '#558b2f' }}>You haven't listed any items yet.</p>
            <Link to="/sell" style={{ color: '#2e7d32', fontWeight: 'bold' }}>
              List an item for sale or donation
            </Link>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {items.map((item) => {
            const badge = TYPE_BADGES[item.listingType] || TYPE_BADGES.sell;
            const status = getStatus(item);

            return (
              <div
                key={item._id}
                style={{
                  display: 'flex',
                  gap: '16px',
                  alignItems: 'center',
                  background: '#fff',
                  borderRadius: '10px',
                  padding: '14px 18px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
                  flexWrap: 'wrap',
                }}
              >
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    style={{ width: '84px', height: '84px', objectFit: 'cover', borderRadius: '8px' }}
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.style.display = 'none';
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '84px',
                      height: '84px',
                      borderRadius: '8px',
                      background: 'linear-gradient(135deg, #2e7d32 0%, #4caf50 100%)',
                      color: '#fff',
                      fontSize: '2rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ♻️
                  </div>
                )}

                <div style={{ flex: '1 1 220px', minWidth: '200px' }}>
                  <h3 style={{ margin: '0 0 4px 0' }}>{item.title}</h3>
                  <div style={{ color: '#558b2f', fontSize: '0.9rem' }}>
                    {item.price === 0 ? 'FREE' : `₹${item.price}`}
                    {item.wasteCategory ? ` · ${item.wasteCategory}` : ''}
                  </div>
                  <div style={{ color: '#666', fontSize: '0.9rem' }}>
                    Quantity left: <strong>{item.quantity}</strong>
                    {' · '}
                    {item.orderCount > 0
                      ? `Ordered by ${item.orderCount} ${item.orderCount === 1 ? 'person' : 'people'}`
                      : 'Not ordered yet'}
                  </div>
                  {item.buyers?.length > 0 && (
                    <div style={{ color: '#666', fontSize: '0.9rem' }}>
                      Buyer{item.buyers.length === 1 ? '' : 's'}: {item.buyers.join(', ')}
                    </div>
                  )}
                </div>

                <div style={{ textAlign: 'right', minWidth: '150px' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      backgroundColor: badge.backgroundColor,
                      color: badge.color,
                      padding: '4px 10px',
                      borderRadius: '12px',
                      fontSize: '0.85rem',
                      fontWeight: 'bold',
                      marginRight: '6px',
                    }}
                  >
                    {badge.label}
                  </span>
                  <span
                    style={{
                      display: 'inline-block',
                      backgroundColor: status.backgroundColor,
                      color: status.color,
                      padding: '4px 10px',
                      borderRadius: '12px',
                      fontSize: '0.85rem',
                      fontWeight: 'bold',
                    }}
                  >
                    {status.label}
                  </span>
                  <div style={{ color: '#888', fontSize: '0.85rem', marginTop: '6px' }}>
                    Listed {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default MyListings;
