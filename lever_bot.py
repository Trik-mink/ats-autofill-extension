from seleniumbase import SB
import os

EXTENSION_PATH = os.path.dirname(os.path.abspath(__file__))

def apply_to_job(sb, job_url):
    """Navigate to job URL, solve CAPTCHA, let extension fill the form."""
    
    sb.activate_cdp_mode(job_url)
    sb.sleep(2)
    
    # Solve CAPTCHA if present
    try:
        sb.solve_captcha()
        sb.sleep(0.5)
    except Exception as e:
        print(f"No CAPTCHA or failed to solve: {e}")
    
    # Wait for form to load
    sb.wait_for_element("#application-form", timeout=15)
    print("Form loaded, extension should be filling...")
    
    # Give extension time to fill the form
    sb.sleep(5)
    
    # Check if form is filled by looking at required fields
    filled = sb.execute_script("""
        const name = document.querySelector('[name="name"]');
        const email = document.querySelector('[name="email"]');
        return !!(name?.value && email?.value);
    """)
    
    if filled:
        print("Form appears to be filled by extension!")
    else:
        print("Warning: Form may not be fully filled")
    
    # Highlight submit button (remove to actually submit)
    sb.highlight('button[type="submit"]')
    sb.sleep(3)
    
    # Uncomment to submit:
    # sb.click('button[type="submit"]')


# Job URLs to apply to
JOB_URLS = [
    "https://jobs.lever.co/example/job-id-1",  # Replace with real URLs
    # "https://jobs.lever.co/example/job-id-2",
]

if __name__ == "__main__":
    print(f"Loading extension from: {EXTENSION_PATH}")
    
    with SB(uc=True, ad_block=True, extension_dir=EXTENSION_PATH) as sb:
        for url in JOB_URLS:
            print(f"\n--- Applying to: {url} ---")
            try:
                apply_to_job(sb, url)
            except Exception as e:
                print(f"Failed: {e}")
